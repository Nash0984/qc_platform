#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

#
# @file Speaks each walkthrough caption with the Kokoro voice on this machine and reports how long each line lasts, so the recording can hold its screen that long.
# @module scripts/narrate_platform_videos
# @see https://github.com/thewh1teagle/kokoro-onnx
# @remarks
# Data handled: narration text about invented example records; nothing is sent off the machine once the voice model is downloaded.
# Access: developer-run; downloads the pinned public model files and writes audio under generated-artifacts.
#

import hashlib
import json
import sys
import urllib.request
from pathlib import Path

import soundfile
from kokoro_onnx import Kokoro

MODELS = Path.home() / ".cache" / "qc-platform" / "kokoro"
RELEASE = (
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/"
    "model-files-v1.0/"
)
# Kokoro-82M weights are Apache-2.0. Each file is checked before use.
FILES = {
    "kokoro-v1.0.onnx": "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
VOICE = "af_heart"
SPEED = 0.95


def model_file(name: str) -> str:
    """Return the cached model file, downloading it once and checking it."""
    path = MODELS / name
    if not path.is_file():
        MODELS.mkdir(parents=True, exist_ok=True)
        partial = path.with_suffix(".download")
        urllib.request.urlretrieve(RELEASE + name, partial)
        partial.rename(path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != FILES[name]:
        raise ValueError(f"{name} does not match its pinned SHA-256: {digest}")
    return str(path)


def main() -> None:
    """Read `{"out": folder, "lines": [text, ...]}` and speak each line."""
    request = json.loads(sys.stdin.read())
    out = Path(request["out"]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    kokoro = Kokoro(
        model_file("kokoro-v1.0.onnx"), model_file("voices-v1.0.bin")
    )
    spoken = []
    for line in request["lines"]:
        name = hashlib.sha256(f"{VOICE} {SPEED} {line}".encode()).hexdigest()
        path = out / f"{name[:16]}.wav"
        if not path.is_file():
            samples, rate = kokoro.create(
                line, voice=VOICE, speed=SPEED, lang="en-us"
            )
            soundfile.write(path, samples, rate)
        spoken.append(
            {"file": str(path), "seconds": soundfile.info(path).duration}
        )
    print(json.dumps(spoken))


if __name__ == "__main__":
    main()
