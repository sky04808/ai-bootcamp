"""대표 장면을 화면에서 쓸 파일로 만든다. (기획서 12장)

사용법:
    python pipeline/export.py raw/chunk1

결과: public/scenes/index.json, public/scenes/{id}/{scene.json, video.mp4, thumb.jpg}
"""

import argparse
import csv
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from clean import STEP, load, load_segment
from clip import AFTER, BEFORE, CLIP_FRAMES, FPS, cut_clip, find_ffmpeg
from detect import detect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/scenes"
CHUNK = 1
MAX_LATE = 0.1      # 영상과 센서가 이보다 어긋나면 장면으로 쓰지 않는다(초)

# 2026-12-29에 확정한 대표 장면. 번호는 candidates.csv와 같고, 화면에는 이 순서로 나온다
SCENES = {
    "cutin-02": "오른쪽 차로에서 빨간 차가 끼어듦",
    "cutin-03": "오른쪽 차로에서 검은 차가 끼어듦",
    "cutin-05": "왼쪽 차로에서 검은 차가 끼어듦",
    "cutin-06": "왼쪽 차로에서 흰 차가 끼어듦",
    "cutin-09": "오른쪽 차로에서 흰 차가 끼어듦",
    "cutin-10": "왼쪽 검은 SUV가 내 차로를 가로지름",
    "close-02": "왼쪽 미니밴이 들어오며 가까워짐",
    "close-09": "왼쪽 검은 SUV가 들어오며 가까워짐",
    "close-15": "앞차를 0.6초 간격으로 따라감",
    "brake-01": "빨간불 앞에서 급하게 감속",
}


def value(number, digits=2):
    """JSON에 넣을 값. 비어 있으면 0이 아니라 null이 되도록 None을 돌려준다."""
    return None if not np.isfinite(number) else round(float(number), digits)


def headline(segment, kind, index):
    if kind == "brake":
        return {"label": "감속도", "value": value(segment.accel[index]), "unit": "m/s²"}
    return {"label": "차간 시간", "value": value(segment.thw[index]), "unit": "초"}


def build_frames(segment, center):
    first, last = center - round(BEFORE / STEP), center + round(AFTER / STEP)
    if first < 0 or last >= len(segment.t):
        raise ValueError("앞뒤가 모자라 15초를 자를 수 없음")
    frames = []
    for step, i in enumerate(range(first, last + 1)):
        lead = segment.lead[i]
        frames.append({
            "t": round(step * STEP, 1),
            "speed": value(segment.speed[i]),
            "accel": value(segment.accel[i]),
            "steer": value(segment.steer[i], 1),
            "leadId": segment.cars[lead].id if lead >= 0 else None,
            "gap": value(segment.gap[i]),
            "thw": value(segment.thw[i]),
            "cars": [
                {"id": car.id, "x": value(car.x[i]), "y": value(car.y[i]), "v": value(car.v[i])}
                for car in segment.cars if np.isfinite(car.x[i])
            ],
        })
    return frames


def build_scene(scene_id, row, data):
    segment = load_segment(data / row["주행"] / row["구간"])
    marked = round(float(row["초"]) / STEP)
    found = next(s for s in detect(segment) if s["index"] == marked)
    kind = scene_id.split("-")[0]
    # 이름표가 둘인 장면은 종류마다 순간이 다르다. 고른 종류의 순간을 8초에 둔다
    index = found["types"][kind]
    lead = segment.lead[index]
    return {
        "id": scene_id,
        "types": [name for name in ("brake", "close", "cutin") if name in found["types"]],
        "title": SCENES[scene_id],
        "duration": BEFORE + AFTER,
        "eventTime": BEFORE,
        "headline": headline(segment, kind, index),
        "focusId": segment.cars[lead].id if lead >= 0 else None,
        "source": {
            "chunk": CHUNK, "route": row["주행"], "segment": int(row["구간"]),
            "startSec": round(index * STEP - BEFORE, 1),
        },
        "frames": build_frames(segment, index),
    }


def check_frames(frame_times, start):
    """원본에 빠진 프레임이 있으면 자른 영상과 센서의 시각이 어긋난다. 그런 장면은 쓰지 않는다."""
    first = round(start * FPS)
    times = frame_times[first:first + CLIP_FRAMES] - frame_times[0]
    if len(times) < CLIP_FRAMES:
        raise ValueError("영상 프레임이 모자람")
    late = np.abs(times - start - np.arange(CLIP_FRAMES) / FPS).max()
    if late > MAX_LATE:
        raise ValueError(f"영상과 센서가 {late:.2f}초 어긋남. 다른 장면을 고르세요")


def write_json(path, content, indent=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    # allow_nan=False: 빈 값이 NaN으로 새어 나가면 바로 오류가 난다
    text = json.dumps(content, ensure_ascii=False, allow_nan=False, indent=indent)
    path.write_text(text, encoding="utf-8", newline="\n")


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def summary(data):
    times = [load(path) for path in data.glob("*/*/global_pose/frame_times")]
    events = {(r["주행"], r["구간"], r["초"]) for r in read_csv(ROOT / "pipeline/events.csv")}
    return {"minutes": round(sum(t[-1] - t[0] for t in times) / 60), "events": len(events)}


def main():
    parser = argparse.ArgumentParser(description="대표 장면 파일을 만든다")
    parser.add_argument("data", type=Path)
    data = parser.parse_args().data
    rows = {row["번호"]: row for row in read_csv(ROOT / "pipeline/candidates.csv")}

    def export(scene_id):
        row, folder = rows[scene_id], OUT / scene_id
        scene = build_scene(scene_id, row, data)
        write_json(folder / "scene.json", scene)
        source = data / row["주행"] / row["구간"] / "video.hevc"
        check_frames(load(source.parent / "global_pose/frame_times"), scene["source"]["startSec"])
        cut_clip(source, folder / "video.mp4", scene["source"]["startSec"] + BEFORE)
        subprocess.run(
            [find_ffmpeg(), "-v", "error", "-y", "-ss", str(BEFORE), "-i", str(folder / "video.mp4"),
             "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", str(folder / "thumb.jpg")],
            check=True,
        )
        return {key: scene[key] for key in ("id", "types", "title", "headline", "source")}

    with ThreadPoolExecutor(4) as pool:
        scenes = list(pool.map(export, SCENES))
    write_json(OUT / "index.json", {"summary": summary(data), "scenes": scenes}, indent=2)
    print(f"장면 {len(scenes)}개 → {OUT}")


if __name__ == "__main__":
    main()
