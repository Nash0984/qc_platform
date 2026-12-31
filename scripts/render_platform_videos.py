#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

#
# @file Exports recorded platform walkthroughs as 1920x1080 captioned videos with close-ups, a title card, a closing card, level-set narration, chapters and posters.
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
# Frame: a 1920x864 picture above a 216 high caption band.
WIDTH, HEIGHT, PICTURE = 1920, 1080, 864
FPS = 30
# Recorded frames are the 1280x800 page at this many pixels to one.
SCALE = 2.5
SOURCE_WIDTH, SOURCE_HEIGHT = 3200, 2000
# zoompan keeps its input's shape, so the recording is padded to the picture's shape first.
PADDED = round(SOURCE_HEIGHT * WIDTH / PICTURE / 2) * 2
# Seconds to move from one close-up to the next, then the slow push-in that follows.
MOVE = 0.7
DRIFT_PER_SECOND = 0.012
MOST_DRIFT = 0.07
# Seconds of card before the narrator starts and after they stop.
CARD_LEAD = 0.4
CARD_TAIL = 0.8
# EBU R128 targets. The true peak target leaves room for what AAC encoding adds.
LOUDNESS = "loudnorm=I=-16:TP=-2:LRA=11"
NAVY = "0x162e51"
FONTS = (
    Path(__file__).resolve().parent.parent
    / "portal/node_modules/@uswds/uswds/dist/fonts/public-sans"
)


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


def narration_inputs(
    lines: list[tuple[str, float]],
) -> tuple[list[str], str]:
    """Ffmpeg inputs and filter that place each (audio file, seconds) line."""
    inputs: list[str] = []
    delayed = []
    for index, (audio, at) in enumerate(lines):
        inputs += ["-i", audio]
        delayed.append(
            f"[{index + 1}:a]adelay={round(at * 1000)}:all=1[a{index}]"
        )
    labels = "".join(f"[a{index}]" for index in range(len(lines)))
    mix = f"{labels}amix=inputs={len(lines)}:normalize=0"
    return inputs, ";".join([*delayed, mix])


def leveled_audio(inputs: list[str], graph: str) -> str:
    """Measure the mixed narration, then set its level in one linear pass."""
    result = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostats",
            "-f",
            "lavfi",
            "-i",
            "anullsrc",
            *inputs,
            "-filter_complex",
            f"{graph},{LOUDNESS}:print_format=json[voice]",
            "-map",
            "[voice]",
            "-f",
            "null",
            "-",
        ],
        text=True,
        capture_output=True,
        check=True,
    )
    found = json.loads(result.stderr[result.stderr.rindex("{") :])
    measured = ":".join(
        f"measured_{name}={found[key]}"
        for name, key in (
            ("I", "input_i"),
            ("TP", "input_tp"),
            ("LRA", "input_lra"),
            ("thresh", "input_thresh"),
        )
    )
    return (
        f"{graph},{LOUDNESS}:{measured}:offset={found['target_offset']}"
        ":linear=true,aresample=48000,apad[voice]"
    )


def camera_segments(views: list[dict], end: float) -> list[tuple]:
    """Turn close-ups into (from, to, seconds, start box, end box) moves in page pixels."""
    segments = []
    box = (views[0]["x"], views[0]["y"], views[0]["w"])
    for index, view in enumerate(views):
        # The first view holds from the first frame.
        start = view["at"] if index else 0.0
        stop = views[index + 1]["at"] if index + 1 < len(views) else end
        if stop <= start:
            continue
        aim = (view["x"], view["y"], view["w"])
        move = min(MOVE, stop - start)
        reached = tuple(
            a + (b - a) * smooth(move / MOVE)
            for a, b in zip(box, aim, strict=True)
        )
        segments.append((start, start + move, MOVE, box, aim, True))
        box = reached
        if stop - start > move:
            shrink = min(MOST_DRIFT, DRIFT_PER_SECOND * (stop - start - move))
            x, y, w = aim
            inner = (
                x + w * shrink / 2,
                y + w * PICTURE / WIDTH * shrink / 2,
                w * (1 - shrink),
            )
            segments.append(
                (start + move, stop, stop - start - move, aim, inner, False)
            )
            box = inner
    return segments


def smooth(part: float) -> float:
    """Ease in and out: 0 at the start, 1 at the end."""
    return part * part * (3 - 2 * part)


def camera_filter(views: list[dict], end: float) -> str:
    """The ffmpeg zoompan filter that follows the recorded close-ups."""
    time = f"(on/{FPS})"
    terms: list[list[str]] = [[], [], []]
    for start, stop, seconds, first, last, eased in camera_segments(views, end):
        part = f"(({time}-{start:.3f})/{seconds:.3f})"
        if eased:
            part = f"({part}*{part}*(3-2*{part}))"
        inside = f"gte({time},{start:.3f})*lt({time},{stop:.3f})"
        for axis in range(3):
            a, b = first[axis] * SCALE, last[axis] * SCALE
            terms[axis].append(f"{inside}*({a:.1f}+{b - a:.1f}*{part})")
    final = camera_segments(views, end)[-1]
    for axis in range(3):
        terms[axis].append(
            f"gte({time},{final[1]:.3f})*{final[4][axis] * SCALE:.1f}"
        )
    x, y, w = ("+".join(axis) for axis in terms)
    side = (PADDED - SOURCE_WIDTH) // 2
    return (
        f"format=yuv444p,pad={PADDED}:{SOURCE_HEIGHT}:{side}:0:color={NAVY},"
        f"zoompan=z='{PADDED}/({w})':x='{side}+{x}':y='{y}':d=1:"
        f"s={WIDTH}x{PICTURE}:fps={FPS}"
    )


def card_events(
    start: float, stop: float, heading: str, line: str
) -> list[str]:
    """The words of a title or closing card."""
    span = f"{ass_time(start)},{ass_time(stop)}"
    # The words grow a little while they are read, so the card is never a still picture.
    grow = rf"\t(0,{round((stop - start) * 1000)},\fscx106\fscy106)"
    return [
        f"Dialogue: 1,{span},Heading,,0,0,0,,{{\\pos(960,400)\\fad(200,200){grow}}}{safe_text(heading)}",
        f"Dialogue: 1,{span},Line,,0,0,0,,{{\\pos(960,660)\\fad(200,200){grow}}}{safe_text(line)}",
    ]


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
    if (
        video_stream["width"] != SOURCE_WIDTH
        or video_stream["height"] != SOURCE_HEIGHT
    ):
        raise ValueError(f"Unexpected recorded size for {source}")
    chapters = clip["chapters"]
    if not chapters:
        raise ValueError(f"No recorded chapters for {clip['id']}")
    subtitle = OUTPUT / f"{clip['id']}.ass"
    header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Public Sans,68,&H00FFFFFF,&H00FFFFFF,&H00512E16,&H00512E16,0,0,0,0,100,100,0,0,1,0,0,5,40,40,0,1
Style: Heading,Public Sans,108,&H00FFFFFF,&H00FFFFFF,&H00512E16,&H00512E16,1,0,0,0,100,100,0,0,1,0,0,5,120,120,0,1
Style: Line,Public Sans,70,&H002EBEFF,&H002EBEFF,&H00512E16,&H00512E16,0,0,0,0,100,100,0,0,1,0,0,5,160,160,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    why, gain = clip["why"], clip["gain"]
    # A silent clip is for people who already know why they are watching: no cards and no sound.
    silent = clip.get("silent", False)
    intro = 0 if silent else why["seconds"] + CARD_LEAD + CARD_TAIL
    outro = 0 if silent else gain["seconds"] + CARD_LEAD + CARD_TAIL
    total = intro + duration + outro
    events = (
        []
        if silent
        else [
            *card_events(0, intro, clip["title"], why["text"]),
            *card_events(intro + duration, total, "Done", gain["text"]),
        ]
    )
    cues = ["WEBVTT\n"]
    transcript = [clip["title"], ""]
    if not silent:
        cues.append(
            f"{vtt_time(CARD_LEAD)} --> {vtt_time(intro)}\n{why['text']}\n"
        )
        transcript.extend([why["text"], ""])
    for index, chapter in enumerate(chapters):
        start = chapter["at"]
        following = (
            chapters[index + 1]["at"] if index + 1 < len(chapters) else duration
        )
        end = caption_end(chapter, following)
        if end <= start:
            raise ValueError(f"Non-increasing chapter timeline in {clip['id']}")
        # The burned words are the spoken ones; the step's title stays in the text files.
        events.append(
            f"Dialogue: 0,{ass_time(start + intro)},{ass_time(end + intro)},Default,,0,0,0,,"
            f"{{\\pos(960,{(HEIGHT + PICTURE) // 2})}}{safe_text(chapter['detail'])}"
        )
        cues.append(
            f"{vtt_time(start + intro)} --> {vtt_time(end + intro)}\n"
            f"{chapter['title']}\n{chapter['detail']}\n"
        )
        transcript.extend([chapter["title"], chapter["detail"], ""])
    if not silent:
        cues.append(
            f"{vtt_time(intro + duration + CARD_LEAD)} --> {vtt_time(total)}\n{gain['text']}\n"
        )
        transcript.extend([gain["text"], ""])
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
    audio_inputs: list[str] = []
    audio_graph = ""
    audio_output = ["-an"]
    if not silent:
        audio_inputs, audio_graph = narration_inputs(
            [
                (why["audio"], CARD_LEAD),
                *((c["audio"], c["at"] + intro) for c in chapters),
                (gain["audio"], intro + duration + CARD_LEAD),
            ]
        )
        audio_graph = ";" + leveled_audio(audio_inputs, audio_graph)
        audio_output = ["-map", "[voice]", "-c:a", "aac", "-b:a", "160k"]
    # The close-ups, a caption band under them, then a card before and after.
    cards = f"lt(t,{intro:.3f})+gt(t,{intro + duration:.3f})"
    video_graph = (
        f"[0:v]fps={FPS},{camera_filter(clip['views'], duration)},"
        f"pad={WIDTH}:{HEIGHT}:0:0:color={NAVY},"
        f"tpad=start_mode=clone:start_duration={intro:.3f}:"
        f"stop_mode=clone:stop_duration={outro:.3f},"
        f"drawbox=color={NAVY}:t=fill:enable='{cards}',"
        f"ass={subtitle_resolved}:fontsdir={FONTS},format=yuv420p[video]"
    )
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
        f"{video_graph}{audio_graph}",
        "-map",
        "[video]",
        *audio_output,
        "-t",
        f"{total:.3f}",
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        "21",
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
        str(min(chapters[1]["at"] + intro + 2.5, total - outro - 1)),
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
                "at": c["at"] + intro,
                "until": c["until"] + intro,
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
