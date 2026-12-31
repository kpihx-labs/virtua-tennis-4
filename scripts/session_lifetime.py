"""Port selection and host lifetime for a local Docker game session."""

from contextlib import contextmanager
import errno
import os
from pathlib import Path
import signal
import socket
import subprocess
import threading
import time


def available_port(host, preferred, protocol):
    with socket.socket(socket.AF_INET, protocol) as probe:
        try:
            probe.bind((host, preferred))
        except OSError as error:
            if error.errno != errno.EADDRINUSE or not preferred:
                raise
            probe.bind((host, 0))
        return probe.getsockname()[1]


@contextmanager
def host_heartbeat(directory):
    lease = directory / "host-heartbeat"
    lease.touch()
    stopped = threading.Event()

    def refresh():
        while not stopped.wait(1):
            lease.touch()

    worker = threading.Thread(target=refresh, daemon=True)
    worker.start()
    try:
        yield
    finally:
        stopped.set()
        worker.join()
        lease.unlink(missing_ok=True)


def watch_host():
    lease = Path("/session/host-heartbeat")
    heartbeat = lease.stat().st_mtime_ns

    def watch():
        last_seen = time.monotonic()
        previous = heartbeat
        while True:
            time.sleep(1)
            try:
                current = lease.stat().st_mtime_ns
            except FileNotFoundError:
                break
            if current != previous:
                previous = current
                last_seen = time.monotonic()
            elif time.monotonic() - last_seen >= 15:
                break
        os.kill(os.getpid(), signal.SIGTERM)
        # Keep a stuck game from retaining the container and its ports.
        time.sleep(25)
        os._exit(1)

    threading.Thread(target=watch, daemon=True).start()


def remove_container(name, process):
    # The Docker CLI may still be creating the container when a signal arrives.
    if process is not None and process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
    container = subprocess.run(["docker", "inspect", "--type=container", name],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                               check=False, timeout=10)
    if container.returncode != 0:
        return
    try:
        subprocess.run(["docker", "stop", "-t", "10", name],
                       stdout=subprocess.DEVNULL, check=False, timeout=15)
    finally:
        subprocess.run(["docker", "rm", "-f", name],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False, timeout=15)


def run_published(name, prepare, ready):
    """Retry when Docker's definitive bind races the local port selection."""
    collisions = (b"port is already allocated", b"address already in use")
    for attempt in range(5):
        command = prepare(attempt != 0)
        process = None
        try:
            subprocess.run([*command[:1], "create", *command[2:]], stdout=subprocess.DEVNULL,
                           check=True, timeout=30)
            start = subprocess.run(["docker", "start", name], capture_output=True, timeout=30)
            if start.returncode:
                if any(collision in start.stderr.lower() for collision in collisions):
                    continue
                raise RuntimeError(start.stderr.decode(errors="replace").strip())
            ready()
            process = subprocess.Popen(["docker", "logs", "--follow", name], start_new_session=True)
            result = subprocess.run(["docker", "wait", name], stdout=subprocess.PIPE, text=True, check=True)
            return int(result.stdout.strip())
        finally:
            remove_container(name, process)
    raise RuntimeError("Docker could not publish the stream after five port selections")
