#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

#
# @file Exports recorded platform walkthroughs as captioned videos with chapters and posters, starting each at the first painted screen.
# @module scripts/render_platform_videos
# @remarks
# Data handled: local recordings made with disposable example accounts and cases; no live household records.
# Access: developer-run export; reads the local recording manifest and writes generated video artifacts.
#

import json
import os
import subprocess
import sys
from datetime import date
from pathlib import Path

# Run with `python3 -I`, which leaves this folder off the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_platform_video_freshness import (  # noqa: E402
    ROOT,
    hash_files,
    shown_files,
    tracked_files,
)

OUTPUT = Path("generated-artifacts/platform-videos")
RECORDINGS = Path("docs/platform-video-recordings.json")
# Seconds of title card before the first screen, and of held last screen after the narrator stops.
INTRO = 2.5
OUTRO = 1.5


def run(*args: str) -> str:
    """Run a media command and fail with its captured diagnostics."""
    result = subprocess.run(args, text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError(
            f"{args[0]} failed ({result.returncode}):\n{result.stderr}"
        )
    return result.stdout


def ass_time(seconds: float) -> str:
    """Format centisecond timestamps with correct minute and hour rollover."""
    centiseconds = round(seconds * 100)
    hours, remainder = divmod(centiseconds, 360000)
    minutes, remainder = divmod(remainder, 6000)
    sec, fraction = divmod(remainder, 100)
    return f"{hours}:{minutes:02}:{sec:02}.{fraction:02}"


def caption_end(chapter: dict, following: float) -> float:
    """A caption leaves the screen at its own end time, so none covers the click that follows it."""
    return min(chapter.get("until", following), following)


def vtt_time(seconds: float) -> str:
    """Format millisecond timestamps for WebVTT descriptions."""
    milliseconds = round(seconds * 1000)
    hours, remainder = divmod(milliseconds, 3600000)
    minutes, remainder = divmod(remainder, 60000)
    sec, fraction = divmod(remainder, 1000)
    return f"{hours:02}:{minutes:02}:{sec:02}.{fraction:03}"


def safe_text(text: str) -> str:
    """Prevent scene text from introducing ASS positioning or styling."""
    return text.replace("\\", " ").replace("{", "(").replace("}", ")")


def narration_inputs(chapters: list[dict]) -> tuple[list[str], str]:
    """Ffmpeg inputs and filter that place each narration file at its caption's time."""
    inputs: list[str] = []
    delayed = []
    voiced = [c for c in chapters if c.get("audio")]
    for index, chapter in enumerate(voiced):
        inputs += ["-i", chapter["audio"]]
        delay = round((chapter["at"] + INTRO) * 1000)
        delayed.append(f"[{index + 1}:a]adelay={delay}:all=1[a{index}]")
    if not voiced:
        return [], ""
    labels = "".join(f"[a{index}]" for index in range(len(voiced)))
    mix = f"{labels}amix=inputs={len(voiced)}:normalize=0,apad[voice]"
    return inputs, ";".join([*delayed, mix])


def render(clip: dict) -> dict:
    """Validate and export one real browser recording and its descriptions."""
    source = Path(clip["source"])
    if not source.is_file():
        raise FileNotFoundError(source)
    probe = json.loads(
        run(
            "ffprobe",
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-of",
            "json",
            str(source),
        )
    )
    # Seconds before the sign-in screen first showed; the export starts there, so the video has no blank first frame.
    lead = float(clip.get("lead", 0))
    duration = float(probe["format"]["duration"]) - lead
    if duration <= 0:
        raise ValueError(
            f"Nothing recorded after the first screen in {clip['id']}"
        )
    video_stream = next(
        s for s in probe["streams"] if s["codec_type"] == "video"
    )
    if video_stream["width"] != 1920 or video_stream["height"] != 1200:
        raise ValueError(f"Unexpected recorded size for {source}")
    chapters = clip["chapters"]
    if not chapters:
        raise ValueError(f"No recorded chapters for {clip['id']}")
    subtitle = OUTPUT / f"{clip['id']}.ass"
    header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1440
PlayResY: 1024
WrapStyle: 0
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVu Sans,27,&H00FFFFFF,&H00FFFFFF,&H002B1B10,&H002B1B10,0,0,0,0,100,100,0,0,1,0,0,2,34,34,20,1
Style: Title,DejaVu Sans,54,&H00FFFFFF,&H00FFFFFF,&H002B1B10,&H002B1B10,1,0,0,0,100,100,0,0,1,0,0,5,80,80,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events = [
        f"Dialogue: 0,{ass_time(0)},{ass_time(INTRO)},Title,,0,0,0,,{safe_text(clip['title'])}"
    ]
    cues = ["WEBVTT\n"]
    transcript = [clip["title"], ""]
    for index, chapter in enumerate(chapters):
        start = chapter["at"]
        following = (
            chapters[index + 1]["at"] if index + 1 < len(chapters) else duration
        )
        end = caption_end(chapter, following)
        if end <= start:
            raise ValueError(f"Non-increasing chapter timeline in {clip['id']}")
        text = (
            r"{\b1}"
            + safe_text(chapter["title"])
            + r"{\b0}\N"
            + safe_text(chapter["detail"])
        )
        events.append(
            f"Dialogue: 0,{ass_time(start + INTRO)},{ass_time(end + INTRO)},Default,,0,0,0,,{text}"
        )
        cues.append(
            f"{vtt_time(start + INTRO)} --> {vtt_time(end + INTRO)}\n"
            f"{chapter['title']}\n{chapter['detail']}\n"
        )
        transcript.extend([chapter["title"], chapter["detail"], ""])
    output_base = OUTPUT.resolve()
    subtitle_resolved = subtitle.resolve()
    try:
        subtitle_resolved.relative_to(output_base)
    except ValueError:
        raise ValueError("Invalid file path") from None
    subtitle_resolved.write_text(header + "\n".join(events) + "\n")
    vtt_path = (OUTPUT / f"{clip['id']}.vtt").resolve()
    try:
        vtt_path.relative_to(output_base)
    except ValueError:
        raise ValueError("Invalid file path") from None
    vtt_path.write_text("\n".join(cues))
    txt_path = (OUTPUT / f"{clip['id']}.txt").resolve()
    try:
        txt_path.relative_to(output_base)
    except ValueError:
        raise ValueError("Invalid file path") from None
    txt_path.write_text("\n".join(transcript))
    target = OUTPUT / f"{clip['id']}.mp4"
    audio_inputs, audio_graph = narration_inputs(chapters)
    # A title card, the recording above a caption bar, then the last screen held.
    video_graph = (
        f"[0:v]pad=1920:1366:0:0:color=0x102b3f,"
        f"tpad=start_duration={INTRO}:color=0x102b3f:"
        f"stop_mode=clone:stop_duration={OUTRO},"
        f"ass={subtitle_resolved},fps=30[video]"
    )
    total = duration + INTRO + OUTRO
    run(
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-ss",
        f"{lead:.3f}",
        "-i",
        str(source),
        *audio_inputs,
        "-filter_complex",
        ";".join(filter(None, [video_graph, audio_graph])),
        "-map",
        "[video]",
        *(
            ["-map", "[voice]", "-c:a", "aac", "-b:a", "128k"]
            if audio_graph
            else []
        ),
        "-t",
        f"{total:.3f}",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
        "-threads",
        "2",
        "-movflags",
        "+faststart",
        str(target),
    )
    poster = OUTPUT / f"{clip['id']}.jpg"
    run(
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-ss",
        str(min(chapters[0]["at"] + INTRO + 2, total / 2)),
        "-i",
        str(target),
        "-frames:v",
        "1",
        "-q:v",
        "3",
        str(poster),
    )
    final_probe = json.loads(
        run(
            "ffprobe",
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-of",
            "json",
            str(target),
        )
    )
    final_stream = next(
        s for s in final_probe["streams"] if s["codec_type"] == "video"
    )
    if (
        final_stream["codec_name"] != "h264"
        or final_stream["pix_fmt"] != "yuv420p"
    ):
        raise ValueError(f"Invalid web export: {target}")
    run("ffmpeg", "-v", "error", "-i", str(target), "-f", "null", "-")
    print(
        f"Exported {target.name}: {total:.1f}s, {target.stat().st_size} bytes",
        flush=True,
    )
    return {
        "id": clip["id"],
        "title": clip["title"],
        "role": clip["role"],
        "file": target.name,
        "poster": poster.name,
        "duration": total,
        "bytes": target.stat().st_size,
        "chapters": [
            {
                "at": c["at"] + INTRO,
                "until": c["until"] + INTRO,
                "title": c["title"],
                "detail": c["detail"],
            }
            for c in chapters
        ],
        "recordedFrom": clip.get("recordedFrom"),
    }


def write_recordings(exports: list[dict]) -> None:
    """Commit-able record of the commit, day and file hashes each clip was recorded from, read by the freshness check."""
    record = json.loads(RECORDINGS.read_text())
    sources = json.loads(
        (ROOT / "scripts" / "platform_video_sources.json").read_text()
    )
    tracked = tracked_files()
    for export in exports:
        if export.get("recordedFrom"):
            record["clips"][export["id"]] = {
                "recordedFrom": export["recordedFrom"],
                "recordedOn": date.today().isoformat(),
                "files": hash_files(
                    ROOT, shown_files(export["id"], tracked, sources)
                ),
            }
    RECORDINGS.write_text(json.dumps(record, indent=2) + "\n")


def main() -> None:
    """Export the explicitly recorded clips listed in the local manifest."""
    manifest = json.loads((OUTPUT / "recordings.json").read_text())
    all_clips = manifest["clips"]
    selected = {
        value.strip()
        for value in os.environ.get("QCP_RECORDING_CLIPS", "").split(",")
        if value.strip()
    }
    if selected:
        available = {clip["id"] for clip in all_clips}
        unknown = selected - available
        if unknown:
            raise ValueError(
                f"Unknown platform recording clips: {sorted(unknown)}"
            )
        clips = [clip for clip in all_clips if clip["id"] in selected]
    else:
        clips = all_clips
    exports = []
    for clip in clips:
        if clip["errors"]:
            raise ValueError(
                f"Unresolved browser errors: {clip['id']}: {clip['errors']}"
            )
        exports.append(render(clip))
    rendered = exports
    videos_file = OUTPUT / "videos.json"
    if selected:
        if not videos_file.is_file():
            raise ValueError(
                "A targeted render requires the existing platform video index."
            )
        existing = json.loads(videos_file.read_text())
        if not isinstance(existing, list):
            raise ValueError("Platform video index must contain a list.")
        by_id = {entry["id"]: entry for entry in existing}
        by_id.update({entry["id"]: entry for entry in exports})
        exports = list(by_id.values())
    videos_file.write_text(json.dumps(exports, indent=2) + "\n")
    write_recordings(rendered)


if __name__ == "__main__":
    main()
