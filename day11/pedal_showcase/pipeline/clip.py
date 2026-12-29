"""ffmpeg로 영상을 자른다. (기획서 13장)"""

import os
import shutil
import subprocess
from pathlib import Path

FPS = 20
BEFORE, AFTER = 8, 7            # 위험 순간 앞뒤로 남기는 시간(초)
CLIP_FRAMES = (BEFORE + AFTER) * FPS


def find_ffmpeg():
    found = shutil.which("ffmpeg")
    if found:
        return found
    # winget으로 막 설치하면 이미 열려 있던 터미널에서는 찾지 못한다
    packages = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/WinGet/Packages"
    for path in packages.glob("Gyan.FFmpeg*/**/ffmpeg.exe"):
        return str(path)
    raise FileNotFoundError("ffmpeg를 찾을 수 없음: winget install Gyan.FFmpeg")


def cut_clip(source, target, event_time):
    """위험 순간이 8초에 오도록 15초(300장)를 잘라 mp4로 만든다."""
    start = round((event_time - BEFORE) * FPS)
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    filters = (
        f"trim=start_frame={start}:end_frame={start + CLIP_FRAMES},"
        "setpts=PTS-STARTPTS,scale=960:-2"
    )
    subprocess.run(
        [find_ffmpeg(), "-v", "error", "-y", "-r", str(FPS), "-i", str(source),
         "-vf", filters, "-c:v", "libx264", "-crf", "26", "-g", "20",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", str(target)],
        check=True,
    )
