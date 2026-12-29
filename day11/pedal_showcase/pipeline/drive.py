"""이어진 10분 주행을 영상 하나로 합친다. (기획서 17장)

사용법:
    python pipeline/drive.py raw/chunk1                       # 후보 표 보기
    python pipeline/drive.py raw/chunk1 {주행} {첫 구간} 이름   # experiment/이름.mp4 만들기

후보 표에는 검출 결과를 넣지 않는다. 놓친 장면을 확인할 사람이 미리 보면 안 되기 때문이다.
"""

import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from clean import load
from clip import FPS, find_ffmpeg

LENGTH = 10
ROOT = Path(__file__).resolve().parents[1]


def windows(data):
    """1분 구간 10개가 빠짐없이 이어진 곳을 모두 찾는다."""
    for route in sorted(p for p in data.iterdir() if p.is_dir()):
        numbers = {int(p.name) for p in route.iterdir()}
        for first in sorted(numbers):
            if all(first + i in numbers for i in range(LENGTH)):
                yield route, first


def fast_share(route, first):
    """30km/h 이상으로 달린 시간의 비율"""
    speeds = [load(route / str(first + i) / "processed_log/CAN/speed/value") for i in range(LENGTH)]
    return float((np.concatenate(speeds) >= 30 / 3.6).mean())


def make_video(route, first, target):
    """구간마다 변환한 뒤 이어 붙인다."""
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        parts = [Path(temp) / f"{i}.mp4" for i in range(LENGTH)]

        def convert(i):
            subprocess.run(
                [find_ffmpeg(), "-v", "error", "-y", "-r", str(FPS),
                 "-i", str(route / str(first + i) / "video.hevc"), "-vf", "scale=960:-2",
                 "-c:v", "libx264", "-crf", "26", "-preset", "veryfast", "-g", "20",
                 "-pix_fmt", "yuv420p", "-an", str(parts[i])],
                check=True,
            )

        with ThreadPoolExecutor(4) as pool:
            list(pool.map(convert, range(LENGTH)))
        listing = Path(temp) / "list.txt"
        listing.write_text("".join(f"file '{part.name}'\n" for part in parts), encoding="utf-8")
        subprocess.run(
            [find_ffmpeg(), "-v", "error", "-y", "-f", "concat", "-i", str(listing),
             "-c", "copy", "-movflags", "+faststart", str(target)],
            check=True,
        )


if __name__ == "__main__":
    data = Path(sys.argv[1])
    if len(sys.argv) == 2:
        for route, first in windows(data):
            print(f"{route.name}  구간 {first}~{first + LENGTH - 1}  "
                  f"30km/h 이상 {fast_share(route, first):.0%}")
    else:
        route, first, name = data / sys.argv[2], int(sys.argv[3]), sys.argv[4]
        make_video(route, first, ROOT / "experiment" / f"{name}.mp4")
        print(f"experiment/{name}.mp4")
