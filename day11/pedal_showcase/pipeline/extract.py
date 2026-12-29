"""comma2k19 ZIP에서 필요한 파일만 꺼낸다.

사용법:
    python pipeline/extract.py raw/Chunk_1.zip raw/chunk1            # 센서 값만
    python pipeline/extract.py raw/Chunk_1.zip raw/chunk1 --video    # 영상도 함께

원본 폴더 이름에는 Windows가 쓸 수 없는 | 문자가 있어서 _로 바꿔 저장한다.
"""

import argparse
import re
import shutil
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SENSOR_FILES = [
    "global_pose/frame_times",
    "processed_log/CAN/speed/t",
    "processed_log/CAN/speed/value",
    "processed_log/CAN/steering_angle/t",
    "processed_log/CAN/steering_angle/value",
    "processed_log/CAN/radar/t",
    "processed_log/CAN/radar/value",
]
VIDEO_FILE = "video.hevc"

# 예: Chunk_1/b0c9d2329ad1606b|2018-08-02--08-34-47/40/video.hevc
MEMBER = re.compile(r"(?:^|/)([0-9a-f]+)\|([0-9-]+)/(\d+)/(.+)$")


def target_path(member_name, with_video):
    """ZIP 안의 이름을 저장할 상대 경로로 바꾼다. 필요 없는 파일이면 None."""
    match = MEMBER.search(member_name)
    if not match:
        return None
    car, date, segment, rest = match.groups()
    if rest in SENSOR_FILES or (with_video and rest == VIDEO_FILE):
        return Path(f"{car}_{date}") / segment / rest
    return None


def extract(zip_path, out_dir, with_video=False, workers=4):
    """파일을 꺼내고 (새로 꺼낸 수, 이미 있던 수)를 돌려준다."""
    out_dir = Path(out_dir)
    with zipfile.ZipFile(zip_path) as archive:
        jobs = []
        for info in archive.infolist():
            path = target_path(info.filename, with_video)
            if path is not None:
                jobs.append((info, out_dir / path))

        def save(job):
            info, path = job
            if path.exists() and path.stat().st_size == info.file_size:
                return False
            path.parent.mkdir(parents=True, exist_ok=True)
            # 도중에 멈춰도 반쪽 파일이 남지 않게 다 쓴 뒤 이름을 바꾼다
            temp = path.with_name(path.name + ".part")
            with archive.open(info) as source, open(temp, "wb") as target:
                shutil.copyfileobj(source, target, 1024 * 1024)
            temp.replace(path)
            return True

        with ThreadPoolExecutor(workers) as pool:
            results = list(pool.map(save, jobs))
    return sum(results), len(results) - sum(results)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="comma2k19 ZIP에서 필요한 파일만 꺼낸다")
    parser.add_argument("zip_path")
    parser.add_argument("out_dir")
    parser.add_argument("--video", action="store_true", help="영상도 꺼낸다")
    args = parser.parse_args()
    new, old = extract(args.zip_path, args.out_dir, args.video)
    print(f"새로 꺼낸 파일 {new}개, 이미 있던 파일 {old}개 → {args.out_dir}")
