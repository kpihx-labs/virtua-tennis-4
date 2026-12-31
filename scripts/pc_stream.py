"""Build and run the local Virtua Tennis 4 stream."""

import argparse
import csv
import fcntl
import io
import json
import os
import re
import signal
import socket
import stat
import subprocess
import sys
import tempfile
from pathlib import Path

from save_seed import load_seed
from session_lifetime import available_port, host_heartbeat, run_published

ROOT = Path(__file__).resolve().parents[1]
CONFIGS = ROOT / "configs"
WORK = ROOT / "work"
LOCALES = {"fr": "1036", "en": "1033", "de": "1031", "it": "1040", "es": "3082"}


def read_config(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or type(data.get("schemaVersion")) is not int or data["schemaVersion"] != 1:
        raise ValueError(f"{path.name}: schemaVersion must be 1")
    return data


def relative_path(value):
    path = Path(value)
    if path.is_absolute() or ".." in path.parts or path == Path("."):
        raise ValueError(f"Expected a relative path: {value!r}")
    return path


def load(configs=CONFIGS):
    wine = read_config(configs / "wine-dxvk.json")
    stream = read_config(configs / "stream.json")
    if len(relative_path(wine["executable"]).parts) != 1:
        raise ValueError("executable must be a filename")
    relative_path(wine["assets"])
    if wine["executable"] not in wine["requiredFiles"]:
        raise ValueError("requiredFiles must include executable")
    for name in wine["requiredFiles"]:
        relative_path(name)
    if wine["locale"] not in LOCALES or wine["controller"] not in ("keyboard", "gamepad"):
        raise ValueError("Unsupported locale or controller")
    if not re.fullmatch(r"[a-f0-9]{64}", wine["dxvkSha256"]):
        raise ValueError("dxvkSha256 must be a SHA-256 digest")
    if not re.fullmatch(r"\d+\.\d+\.\d+", wine["dxvkVersion"]):
        raise ValueError("dxvkVersion must contain three numeric components")
    if not re.fullmatch(r"\d+\.\d+[a-zA-Z0-9.+~:-]*", wine["winePackageVersion"]):
        raise ValueError("Invalid Wine package version")
    for key, value in wine["dxvkOptions"].items():
        if not re.fullmatch(r"\w+\.\w+", key) or not re.fullmatch(r"[a-zA-Z0-9_. +;-]+", value):
            raise ValueError(f"Invalid DXVK option: {key}")
    if stream["listen"] != "127.0.0.1":
        raise ValueError("The stream must use 127.0.0.1")
    for key in ("https", "basicAuth", "softwareEncode"):
        if type(stream[key]) is not bool:
            raise ValueError(f"{key} must be a boolean")
    for key, lower, upper in (
        ("port", 0, 65535), ("icePort", 0, 65535), ("width", 640, 3840),
        ("height", 480, 2160), ("fps", 15, 60), ("videoBitrateKbps", 500, 30000),
        ("audioBitrateBps", 32000, 256000),
    ):
        if type(stream[key]) is not int or not lower <= stream[key] <= upper:
            raise ValueError(f"{key} must be an integer in {lower}..{upper}")
    if stream["width"] % 2 or stream["height"] % 2:
        raise ValueError("Stream width and height must be even")
    if not re.fullmatch(r"/dev/dri/renderD\d+", stream["renderNode"]):
        raise ValueError("renderNode must be a DRM render device")
    if not re.fullmatch(r"[a-z0-9][a-z0-9._/-]*:[a-zA-Z0-9_][a-zA-Z0-9_.-]*", stream["image"]):
        raise ValueError("image must be an explicit Docker image tag")
    return wine, stream


def validate_assets(wine):
    assets = (ROOT / wine["assets"]).resolve()
    if not assets.is_relative_to(ROOT / "assets"):
        raise ValueError("The game path must resolve under assets/")
    for name in wine["requiredFiles"]:
        file = assets / name
        if not file.resolve().is_relative_to(assets) or not file.is_file() or file.stat().st_size == 0:
            raise ValueError(f"Missing local game file: {name}")
    with (assets / wine["executable"]).open("rb") as binary:
        if binary.read(2) != b"MZ":
            raise ValueError("Expected the original Windows executable under assets/")
    return assets


def mount(source, target, readonly=True):
    fields = ["type=bind", f"source={source}", f"target={target}"]
    if readonly:
        fields.append("readonly")
    buffer = io.StringIO()
    csv.writer(buffer, lineterminator="").writerow(fields)
    return ["--mount", buffer.getvalue()]


def build(wine, stream):
    subprocess.run([
        "docker", "build", "--platform=linux/amd64", "-t", stream["image"],
        "-f", "containers/stream/Dockerfile",
        "--build-arg", f"WINE_PACKAGE_VERSION={wine['winePackageVersion']}",
        "--build-arg", f"DXVK_VERSION={wine['dxvkVersion']}",
        "--build-arg", f"DXVK_SHA256={wine['dxvkSha256']}", ".",
    ], cwd=ROOT, check=True)


def gpu_flags(stream):
    device = Path(stream["renderNode"])
    metadata = device.stat()
    if not stat.S_ISCHR(metadata.st_mode):
        raise ValueError("renderNode is not a character device")
    return ["--device", str(device), "--group-add", str(metadata.st_gid)]


def url(stream):
    scheme = "https" if stream["https"] else "http"
    return f"{scheme}://{stream['listen']}:{stream['port']}/"


def run(wine, stream, assets, gpu, seed=None):
    if os.getuid() == 0:
        raise ValueError("Run as a regular account with access to local Docker")
    state = WORK / "runtime"
    if seed is not None:
        state = state / "seeded" / seed[0]
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (state / "lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise ValueError("A local session is already running") from error
        with tempfile.TemporaryDirectory(prefix="stream-", dir=WORK) as tmp, host_heartbeat(Path(tmp)):
            session = Path(tmp)
            if seed is not None:
                (session / "progress.sav").write_bytes(seed[1])
            # Match the caller's numeric IDs without passing the host account name.
            (session / "passwd").write_text(
                "root:x:0:0:root:/root:/bin/sh\n"
                f"player:x:{os.getuid()}:{os.getgid()}:Player:/state/home:/bin/sh\n"
                "nobody:x:65534:65534:nobody:/nonexistent:/usr/sbin/nologin\n",
                encoding="utf-8",
            )
            if stream["basicAuth"]:
                password = WORK / "stream-password"
                if not password.is_file() or not password.read_text(encoding="utf-8").strip():
                    raise ValueError("Set the local password in work/stream-password")
                (session / "password").touch(mode=0o600)
                (session / "password").write_bytes(password.read_bytes())
            listen = stream["listen"]
            name = f"vt4-{session.name}"
            effective = {**stream}

            def prepare(retry):
                for key, protocol in (("port", socket.SOCK_STREAM), ("icePort", socket.SOCK_DGRAM)):
                    effective[key] = available_port(listen, 0 if retry else stream[key], protocol)
                (session / "settings.json").write_text(json.dumps({
                    "wine": {**wine, "lcid": LOCALES[wine["locale"]]}, "stream": effective,
                }), encoding="utf-8")
                return [
                    "docker", "run", "--rm", "--init", "--name", name,
                    "--platform=linux/amd64", "--cap-drop=ALL", "--security-opt=no-new-privileges",
                    "--user", f"{os.getuid()}:{os.getgid()}", "--shm-size=256m",
                    "-p", f"{listen}:{effective['port']}:8080/tcp",
                    "-p", f"{listen}:{effective['icePort']}:{effective['icePort']}/udp",
                    *gpu,
                    *mount(session, "/session"),
                    *mount(session / "passwd", "/etc/passwd"),
                    *mount(assets, "/game"),
                    *mount(state, "/state", readonly=False),
                    stream["image"],
                ]

            return run_published(name, prepare, lambda: print(f"Chromium: {url(effective)}", flush=True))


def interrupted(_signum, _frame):
    raise KeyboardInterrupt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--save-profile", type=Path, help="Local verified save profile JSON")
    parser.add_argument("--configs", type=Path, default=CONFIGS)
    parser.add_argument("command", choices=("validate", "build", "preflight", "run"))
    args = parser.parse_args()
    wine, stream = load(args.configs)
    seed = load_seed(args.save_profile) if args.save_profile is not None else None
    if args.command == "validate":
        return 0
    if args.command == "build":
        build(wine, stream)
        return 0
    assets = validate_assets(wine)
    gpu = gpu_flags(stream)
    if args.command == "preflight":
        subprocess.run(["docker", "run", "--rm", "--platform=linux/amd64", *gpu,
                        "--entrypoint", "vulkaninfo", stream["image"], "--summary"],
                       check=True, timeout=40)
        print(f"Local game and Vulkan are available. Stream: {url(stream)}")
        return 0
    return run(wine, stream, assets, gpu, seed)


if __name__ == "__main__":
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, interrupted)
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError, subprocess.SubprocessError) as error:
        sys.exit(f"Runtime: {error}")
