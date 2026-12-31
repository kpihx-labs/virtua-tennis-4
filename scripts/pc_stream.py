#!/usr/bin/env python3
"""Configure the Games/blur Wine/DXVK and Selkies adapter for a local PC install."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
import signal
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "config/pc-runtime.json"
CORE = ROOT / "config/core.json"


def read(path):
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict) or type(value.get("schemaVersion")) is not int or value["schemaVersion"] != 1:
        raise ValueError(f"{path}: expected schemaVersion 1")
    return value


def private_write(path, content):
    with open(path, "x", opener=lambda name, flags: os.open(name, flags, 0o600),
              encoding="utf-8") as output:
        output.write(content)


def resolve(path):
    return ROOT / path


def local_file(source, name):
    if not isinstance(name, str) or Path(name).name != name or name in (".", ".."):
        raise ValueError(f"Expected a filename in the PC installation: {name}")
    file = source / name
    if not file.is_file() or file.is_symlink() or not file.stat().st_size:
        raise ValueError(f"Missing regular PC runtime file: {file}")
    return file


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=CONFIG)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--prepare", action="store_true", help="Pin your verified installation and create private stream credentials")
    mode.add_argument("--check", action="store_true", help="Validate the container, driver, runtime and stream settings")
    args = parser.parse_args()
    settings = read(args.config)
    core = read(CORE)
    source = resolve(core["streamAdapter"]["assetRoot"]).resolve()
    if not source.is_relative_to(ROOT / "assets"):
        raise ValueError("core.streamAdapter.assetRoot must resolve inside assets/")
    for name in settings["requiredFiles"]:
        local_file(source, name)
    exe = local_file(source, settings["executable"])
    stream = dict(settings["stream"])
    work = (ROOT / "work").resolve()
    if work != ROOT / "work":
        raise ValueError("work/ must be a local directory")
    identity = resolve(settings["identity"]).resolve()
    password = resolve(stream["password_file"]).resolve()
    if not identity.is_relative_to(work) or not password.is_relative_to(work) or identity == password:
        raise ValueError("PC identity and password must use distinct paths under work/")
    if args.prepare:
        for location in [identity, password]:
            location.parent.mkdir(parents=True, exist_ok=True)
        if not identity.exists():
            with exe.open("rb") as binary:
                digest = hashlib.file_digest(binary, "sha256").hexdigest()
            private_write(identity, json.dumps({"schemaVersion": 1, "executableSha256": digest}) + "\n")
        if not password.exists():
            private_write(password, secrets.token_urlsafe(27) + "\n")
        print(f"Identity: {identity}\nStream password file: {password}")
        return 0
    provider = resolve(settings["provider"]).resolve(strict=True)
    sys.path.insert(0, str(provider / "scripts"))
    import run_stream
    run_stream.ROOT = ROOT
    signal.signal(signal.SIGTERM, run_stream.wine.on_terminate)
    if not identity.is_file() or not password.is_file():
        raise ValueError("Run --prepare after verifying the provenance and license of your PC installation")
    for key in ["dxvk_cache", "password_file", "tls_cert", "tls_key"]:
        if stream[key] is not None:
            stream[key] = str(resolve(stream[key]).resolve())
    work.mkdir(exist_ok=True)
    wine = {
        "schema": 1,
        "source": str(source),
        "executable": exe.name,
        "executable_sha256": read(identity)["executableSha256"],
        "arguments": settings["arguments"],
        "wine_version": settings["wineVersion"],
        "dxvk_version": settings["dxvkVersion"],
        "dxvk_archive_sha256": settings["dxvkArchiveSha256"],
        "dxvk_options": settings["dxvkOptions"],
    }
    with tempfile.TemporaryDirectory(prefix="pc-stream-", dir=work) as directory:
        path = Path(directory)
        stream["wine_manifest"] = "wine.json"
        (path / "wine.json").write_text(json.dumps(wine), encoding="utf-8")
        (path / "stream.json").write_text(json.dumps(stream), encoding="utf-8")
        return run_stream.run_container(path / "stream.json", args.check)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, TypeError, ImportError, subprocess.SubprocessError) as error:
        print(f"PC stream: {error}", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        sys.exit(130)
