"""Load and verify an explicitly supplied local save seed."""

import hashlib
import json
from pathlib import Path
import re


def load_seed(profile):
    data = json.loads(profile.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or set(data) != {"version", "save", "sha256"}:
        raise ValueError("Expected save profile fields version, save and sha256")
    if type(data["version"]) is not int or data["version"] != 1:
        raise ValueError("Unsupported save profile version")
    if not isinstance(data["save"], str) or not data["save"]:
        raise ValueError("Expected a save file path")
    digest = data["sha256"]
    if not isinstance(digest, str) or not re.fullmatch(r"[a-f0-9]{64}", digest):
        raise ValueError("Expected a lowercase SHA-256 digest")
    source = (profile.resolve().parent / Path(data["save"])).resolve(strict=True)
    if not source.is_file() or not 1 <= source.stat().st_size <= 16 * 1024 * 1024:
        raise ValueError("Expected a non-empty local save file of at most 16 MiB")
    save = source.read_bytes()
    if hashlib.sha256(save).hexdigest() != digest:
        raise ValueError("Save SHA-256 does not match the profile")
    return digest, save
