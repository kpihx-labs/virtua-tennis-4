"""Capture an interactive Chromium QA pass against the local game stream."""

import argparse
import json
import os
from contextlib import contextmanager
from pathlib import Path

from pc_stream import CONFIGS, WORK, load, url

INSTRUMENTATION = """
(() => {
    const Peer = window.RTCPeerConnection;
    window.qaPeers = [];
    window.RTCPeerConnection = class extends Peer {
        constructor(...args) {
            super(...args);
            window.qaPeers.push(this);
        }
    };
})();
"""

SAMPLE = """async () => {
    for (const peer of window.qaPeers) {
        const stats = await peer.getStats();
        const rows = [...stats.values()];
        const video = rows.find(row => row.type === 'inbound-rtp' && row.kind === 'video' && row.framesDecoded);
        if (!video) continue;
        const transport = stats.get(video.transportId);
        const pair = transport && stats.get(transport.selectedCandidatePairId);
        const codec = stats.get(video.codecId);
        const audio = rows.find(row => row.type === 'inbound-rtp' && row.kind === 'audio');
        return {
            time: video.timestamp,
            frames: video.framesDecoded,
            width: video.frameWidth,
            height: video.frameHeight,
            dropped: video.framesDropped,
            jitterSeconds: video.jitter,
            bufferSeconds: video.jitterBufferDelay,
            bufferFrames: video.jitterBufferEmittedCount,
            decodeSeconds: video.totalDecodeTime,
            roundTripSeconds: pair?.currentRoundTripTime ?? null,
            codec: codec?.mimeType,
            audioPackets: audio?.packetsReceived ?? 0,
            dataChannel: rows.some(row => row.type === 'data-channel' && row.state === 'open'),
        };
    }
    return null;
}"""


@contextmanager
def chromium_page(stream, headless, address):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=headless,
            executable_path=os.environ.get("CHROMIUM_PATH"),
            args=["--autoplay-policy=no-user-gesture-required", "--disable-background-networking"],
        )
        try:
            options = {"viewport": {"width": stream["width"], "height": stream["height"]},
                       "ignore_https_errors": stream["https"]}
            if stream["basicAuth"]:
                options["http_credentials"] = {
                    "username": "player",
                    "password": (WORK / "stream-password").read_text(encoding="utf-8").strip(),
                }
            page = browser.new_page(**options)
            page.add_init_script(INSTRUMENTATION)
            page.goto(address, wait_until="domcontentloaded")
            yield page, browser.version
        finally:
            browser.close()


def wait_for_rtp(page):
    for _ in range(60):
        stats = page.evaluate(SAMPLE)
        if stats and stats["dataChannel"] and stats["frames"] > 10:
            return
        page.wait_for_timeout(500)
    raise RuntimeError("Chromium did not receive WebRTC video and open its input data channel")


def measure(page, seconds=6):
    first = page.evaluate(SAMPLE)
    page.wait_for_timeout(seconds * 1000)
    last = page.evaluate(SAMPLE)
    if not first or not last or last["frames"] <= first["frames"]:
        raise RuntimeError("No new WebRTC video frames during the measurement")
    elapsed = (last["time"] - first["time"]) / 1000
    frames = last["frames"] - first["frames"]
    buffered = last["bufferFrames"] - first["bufferFrames"]
    rtt = last["roundTripSeconds"]
    return {
        "sampleSeconds": round(elapsed, 2),
        "decodedFrames": frames,
        "decodedFps": round(frames / elapsed, 2),
        "decodedSize": [last["width"], last["height"]],
        "codec": last["codec"],
        "iceRoundTripMs": None if rtt is None else round(rtt * 1000, 3),
        "rtpJitterMs": round(last["jitterSeconds"] * 1000, 3),
        "meanJitterBufferMs": (
            round((last["bufferSeconds"] - first["bufferSeconds"]) * 1000 / buffered, 3)
            if buffered else None
        ),
        "meanDecodeMs": round((last["decodeSeconds"] - first["decodeSeconds"]) * 1000 / frames, 3),
        "audioPacketsReceived": last["audioPackets"] - first["audioPackets"],
        "inputDataChannelOpen": last["dataChannel"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--configs", type=Path, default=CONFIGS)
    parser.add_argument("--url", help="Actual loopback URL printed by the stream launcher")
    args = parser.parse_args()
    _, stream = load(args.configs)
    address = args.url or url(stream)
    dest = WORK / "proofs" / "pc"
    dest.mkdir(parents=True, exist_ok=True)
    with chromium_page(stream, headless=False, address=address) as (page, version):
        wait_for_rtp(page)
        for filename, prompt in (
            ("title.png", "Laisse le jeu sur le titre"),
            ("menu.png", "Ouvre le menu principal"),
            ("match.png", "Démarre un match-exhibition"),
            ("input.png", "Mets le match en pause avec Espace ou START"),
        ):
            input(f"{prompt}, puis appuie sur Entrée dans ce terminal. ")
            page.screenshot(path=dest / filename)
        input("Reprends le match, lance un échange, puis appuie sur Entrée ici pour mesurer. ")
        stats = {"url": address, "chromium": version, **measure(page)}
        (dest / "metrics.json").write_text(json.dumps(stats, indent=2) + "\n", encoding="utf-8")
    print(dest)


if __name__ == "__main__":
    main()
