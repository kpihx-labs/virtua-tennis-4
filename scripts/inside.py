"""Run Wine on Selkies' private X11, PulseAudio and input session."""

import json
import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

if __package__:
    from .session_lifetime import watch_host
else:
    from session_lifetime import watch_host

STATE = Path("/state")
PREFIX = STATE / "prefix"
GAME = Path("/game")
STATUS = Path("/tmp/game-exit")
SELKIES = "/opt/selkies/bin/selkies"
WINESERVER = "/usr/lib/x86_64-linux-gnu/wine/wineserver"
REGISTRY_KEY = r"HKLM\Software\SEGA\Virtua Tennis 4"
SAVE_FOLDER = r"Virtua Tennis 4\Saved Games"
DISABLED = "00000000-0000-0000-0000-000000000000"
KEYBOARD = "00000001-0000-0000-0000-000000000000"
XINPUT = "00000002-0000-0000-0000-000000000000"
KEY_FIELDS = (
    "confirmTopspin", "backSuperShot", "slice", "lob",
    "leftBumper", "rightBumper", "leftTrigger", "rightTrigger",
    "camera", "startPause", "up", "down", "left", "right",
)


def game_config(wine, stream):
    keys = [wine["keyboard"][key] for key in KEY_FIELDS]
    if any(type(key) is not int or not 1 <= key <= 254 for key in keys):
        raise ValueError("Keyboard bindings must be Windows virtual-key codes in 1..254")
    keyboard = (*keys[:10], 0, 255, 0, 255, 2, *keys[10:])
    player = XINPUT if wine["controller"] == "gamepad" else KEYBOARD
    # The game uses a fixed Xbox layout and four editable keyboard layouts per player.
    lines = [
        "Default", "Default", "DXVK", "(#0)", "(#0)",
        str(stream["width"]), str(stream["height"]), "60",
        "1", "0", "0", "0", "0",
        f"{player} {DISABLED} 0 0", *[f"{DISABLED} {DISABLED} 0 0"] * 3,
        "1", KEYBOARD, *[" ".join(map(str, keyboard)) + " "] * 16,
    ]
    return ("\r\n".join(lines) + "\r\n").encode("utf-16")


def setup_wine(wine, stream):
    os.environ.update(
        WINEPREFIX=str(PREFIX),
        WINEDEBUG="-all",
        WINEDLLOVERRIDES="winemenubuilder.exe,mscoree,mshtml,gameux=;d3d9,xlive=n",
        PULSE_SINK="output",
        DXVK_LOG_PATH=str(STATE / "logs"),
        DXVK_CONFIG_FILE=str(STATE / "dxvk.conf"),
    )
    (STATE / "logs").mkdir(exist_ok=True)
    (STATE / "dxvk.conf").write_text(
        "".join(f"{key} = {value}\n" for key, value in wine["dxvkOptions"].items()),
        encoding="utf-8",
    )
    if not (PREFIX / "system.reg").is_file():
        subprocess.run(["wineboot", "-u"], check=True, timeout=180)
        subprocess.run([WINESERVER, "-w"], check=True, timeout=90)
    shutil.copyfile("/opt/dxvk/x32/d3d9.dll", PREFIX / "drive_c/windows/syswow64/d3d9.dll")
    for value, data in {
        "InstallLocation": "Z:\\game\\",
        "SaveLocation": SAVE_FOLDER,
        "Steam": "yes",
        "locale": wine["lcid"],
    }.items():
        subprocess.run(["wine", "reg", "add", REGISTRY_KEY, "/v", value, "/d", data, "/f", "/reg:32"],
                       check=True, timeout=40)
    saved = PREFIX / "drive_c/users/player/Documents/Virtua Tennis 4/Saved Games"
    saved.mkdir(parents=True, exist_ok=True)
    seed = Path("/session/progress.sav")
    save = saved / "1000g00800400.sav"
    if seed.is_file() and not save.exists():
        staged = saved / "progress.tmp"
        staged.write_bytes(seed.read_bytes())
        staged.replace(save)
    config_tmp = saved / "Config.tmp"
    config_tmp.write_bytes(game_config(wine, stream))
    config_tmp.replace(saved / "Config.txt")


def ensure_audio():
    sinks = subprocess.check_output(["pactl", "list", "short", "sinks"], text=True, timeout=10)
    if not any(row.split()[1] == "output" for row in sinks.splitlines()):
        subprocess.run(["pactl", "load-module", "module-null-sink", "sink_name=output"],
                       check=True, timeout=10)


def desktop(settings):
    wm = subprocess.Popen(["openbox", "--sm-disable"], stdout=subprocess.DEVNULL)
    code = 1
    try:
        ensure_audio()
        setup_wine(settings["wine"], settings["stream"])
        exe = settings["wine"]["executable"]
        print(f"Launching {exe} with Wine and DXVK", flush=True)
        code = subprocess.call(["wine", exe], cwd=GAME)
        subprocess.run([WINESERVER, "-w"], timeout=20, check=False)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print(f"Game session: {error}", file=sys.stderr, flush=True)
    finally:
        wm.terminate()
        STATUS.write_text(str(code), encoding="utf-8")
    # Keep the desktop child alive until the supervisor shuts down Selkies.
    signal.pause()


def server(settings):
    stream = settings["stream"]
    for key, name in {
        "HOME": "home", "XDG_DATA_HOME": "data", "XDG_CONFIG_HOME": "config",
        "XDG_CACHE_HOME": "cache", "XDG_STATE_HOME": "state",
    }.items():
        path = STATE / name
        path.mkdir(mode=0o700, exist_ok=True)
        os.environ[key] = str(path)
    os.environ.update(USER="player", LOGNAME="player", LANG="C.UTF-8")
    ice = Path("/tmp/ice.json")
    ice.write_text('{"iceServers":[]}', encoding="utf-8")
    ice.chmod(0o600)
    gpu = stream["renderNode"]
    command = [
        SELKIES, "session", "--session=python3 -B /app/inside.py child",
        "--wayland=false", "--mode=webrtc", "--enable-dual-mode=false", "--webrtc-ice-lite=true",
        "--addr=0.0.0.0", "--port=8080",
        f"--enable-https={str(stream['https']).lower()}",
        f"--enable-basic-auth={str(stream['basicAuth']).lower()}",
        f"--rtc-config-json={ice}", "--stun-host=", "--turn-host=", "--turn-shared-secret=",
        f"--webrtc-public-ip={stream['listen']}", f"--webrtc-udp-mux-port={stream['icePort']}",
        "--enable-clipboard=false", "--file-transfers=none", "--file-dialogs=false",
        "--printing-enabled=false", "--microphone-enabled=false", "--webcam-enabled=false",
        "--command-enabled=false", "--enable-sharing=false", "--pelorus=false",
        "--enable-player2=false", "--enable-player3=false", "--enable-player4=false",
        "--keyboard-keys-only=true", "--gamepad-enabled=true", "--gamepad-on-start=true",
        "--uinput-gamepad=false", "--app-logs=true", "--video-streaming-mode=true",
        "--audio-device-name=output.monitor", "--encoder=h264enc", "--rate-control-mode=cbr",
        f"--render-dri={gpu}", f"--encode-dri={gpu}", f"--use-cpu={str(stream['softwareEncode']).lower()}",
        f"--manual-width={stream['width']}", f"--manual-height={stream['height']}",
        f"--framerate={stream['fps']}-{stream['fps']}",
        f"--video-bitrate={stream['videoBitrateKbps']}-{stream['videoBitrateKbps']}",
        f"--audio-bitrate={stream['audioBitrateBps']}",
    ]
    if stream["basicAuth"]:
        command.extend(["--basic-auth-user=player", "--basic-auth-password-file=/session/password"])
    process = subprocess.Popen(command, start_new_session=True)
    try:
        while process.poll() is None and not STATUS.exists():
            time.sleep(0.25)
        if STATUS.exists():
            return int(STATUS.read_text(encoding="utf-8"))
        raise ValueError(f"Selkies ended before the game (status {process.returncode})")
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=8)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()


def interrupted(_signum, _frame):
    raise KeyboardInterrupt


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, interrupted)
    try:
        if len(sys.argv) == 1:
            watch_host()
        settings = json.loads(Path("/session/settings.json").read_text(encoding="utf-8"))
        sys.exit(desktop(settings) if sys.argv[1:] == ["child"] else server(settings))
    except KeyboardInterrupt:
        sys.exit(130)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        sys.exit(f"Runtime: {error}")
