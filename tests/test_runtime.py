import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from inside import DISABLED, KEYBOARD, XINPUT, game_config
from pc_stream import CONFIGS, load, mount, url


class RuntimeTests(unittest.TestCase):
    def test_default_stream(self):
        wine, stream = load()
        self.assertEqual(wine["executable"], "VT4.exe")
        self.assertEqual(wine["locale"], "fr")
        self.assertFalse(stream["https"])
        self.assertFalse(stream["basicAuth"])
        self.assertTrue(url(stream).startswith("http://127.0.0.1:"))

    def test_rejects_non_loopback_and_non_boolean_auth(self):
        for override in ({"listen": "0.0.0.0"}, {"basicAuth": "false"}):
            with self.subTest(override=override), tempfile.TemporaryDirectory() as tmp:
                configs = Path(tmp)
                wine, stream = load()
                (configs / "wine-dxvk.json").write_text(json.dumps(wine))
                (configs / "stream.json").write_text(json.dumps(stream | override))
                with self.assertRaises(ValueError):
                    load(configs)

    def test_mount_paths_with_spaces_and_commas(self):
        source = Path("/some directory, with a comma/game")
        flag, spec = mount(source, "/game")
        self.assertEqual(flag, "--mount")
        self.assertEqual(next(csv.reader([spec])),
                         ["type=bind", f"source={source}", "target=/game", "readonly"])

    def test_native_config_uses_stream_size_and_keyboard_slot(self):
        wine, stream = load(CONFIGS)
        native = game_config(wine, stream | {"width": 960, "height": 540})
        self.assertTrue(native.startswith(b"\xff\xfe"))
        lines = native.decode("utf-16").splitlines()
        self.assertEqual(lines[5:8], ["960", "540", "60"])
        self.assertEqual(lines[13].split(), [KEYBOARD, DISABLED, "0", "0"])
        self.assertEqual(lines[17:19], ["1", KEYBOARD])
        self.assertEqual(lines[19].split()[0], str(wine["keyboard"]["confirmTopspin"]))
        self.assertEqual(len(lines[19:]), 16)

    def test_gamepad_assigns_xinput_to_player_one(self):
        wine, stream = load()
        lines = game_config(wine | {"controller": "gamepad"}, stream).decode("utf-16").splitlines()
        self.assertEqual(lines[13].split()[0], XINPUT)
        self.assertEqual(lines[17:19], ["1", KEYBOARD])
