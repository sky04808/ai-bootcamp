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
from dataclasses import replace
from pathlib import Path

import numpy as np

from clean import ADDRESS, STEP, V_REL, Car, X, Y, find_lead, load, load_segment, resample, time_gap
from clip import AFTER, BEFORE, CLIP_FRAMES, FPS, cut_clip, find_ffmpeg
from detect import clip_start, detect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/scenes"
CHUNK = 1
MAX_LATE = 0.1      # 영상과 센서가 이보다 어긋나면 장면으로 쓰지 않는다(초)

# 2026-12-29에 확정한 대표 장면. 번호는 candidates.csv와 같고, 화면에는 이 순서로 나온다
SCENES = {
    "brake-01": "마주 오던 트럭이 내 앞을 가로질러 급브레이크",
    "cutin-02": "오른쪽 차로에서 빨간 차가 끼어듦",
    "cutin-03": "오른쪽 차로에서 검은 차가 끼어듦",
    "cutin-05": "왼쪽 차로에서 검은 차가 끼어듦",
    "cutin-06": "왼쪽 차로에서 흰 차가 끼어듦",
    "cutin-09": "오른쪽 차로에서 흰 차가 끼어듦",
    "cutin-10": "왼쪽 검은 SUV가 내 차로를 가로지름",
    "close-02": "왼쪽 미니밴이 들어오며 가까워짐",
    "close-09": "왼쪽 검은 SUV가 들어오며 가까워짐",
    "close-15": "앞차를 0.6초 간격으로 따라감",
    "brake-02": "빨간불 앞에서 급하게 감속",
}

# 레이더 정리(clean.py)는 잠깐 보인 것과 거의 멈춘 것을 버린다. 옆으로 가로지르는 트럭도 그래서 빠진다.
# 영상에서 트럭임을 확인한 기록만 원본 그대로 되살린다. (레이더 주소, 시작 초, 끝 초)
RESTORED = {"brake-01": [(528, 0.0, 1.0), (541, 2.5, 3.1)]}
NOTES = {
    "brake-01": "원본 기록이 급브레이크 직전에 시작해 앞부분이 짧습니다. "
                "레이더가 트럭을 놓친 동안에는 3D에 트럭이 나오지 않습니다.",
}


def value(number, digits=2):
    """JSON에 넣을 값. 비어 있으면 0이 아니라 null이 되도록 None을 돌려준다."""
    return None if not np.isfinite(number) else round(float(number), digits)


def headline(segment, kind, index):
    if kind == "brake":
        return {"label": "감속도", "value": value(segment.accel[index]), "unit": "m/s²"}
    return {"label": "차간 시간", "value": value(segment.thw[index]), "unit": "초"}


def restore_car(segment, folder, pieces):
    """정리하면서 버린 레이더 기록을 차 한 대로 되살린다. 기록이 없는 시간은 비워 둔다."""
    can = folder / "processed_log/CAN/radar"
    t = load(can / "t") - load(folder / "global_pose/frame_times")[0]
    radar = load(can / "value")
    x, y, v = (np.full(len(segment.t), np.nan) for _ in range(3))
    for address, start, end in pieces:
        rows = (radar[:, ADDRESS] == address) & (t >= start) & (t <= end)
        for target, column in ((x, X), (y, Y), (v, V_REL)):
            found = resample(t[rows], radar[rows, column], segment.t)
            target[np.isfinite(found)] = found[np.isfinite(found)]
    cars = [*segment.cars, Car("restored", x, y, segment.speed + v)]
    lead, gap = find_lead(cars, len(segment.t))
    return replace(segment, cars=cars, lead=lead, gap=gap, thw=time_gap(gap, segment.speed))


def build_frames(segment, first):
    last = first + round((BEFORE + AFTER) / STEP)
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
    start = clip_start(segment, index, found["types"])
    if start is None:
        raise ValueError("앞뒤가 모자라 15초를 자를 수 없음")
    if scene_id in RESTORED:
        segment = restore_car(segment, data / row["주행"] / row["구간"], RESTORED[scene_id])
    lead = segment.lead[index]
    return {
        "id": scene_id,
        "types": [name for name in ("brake", "close", "cutin") if name in found["types"]],
        "title": SCENES[scene_id],
        "duration": BEFORE + AFTER,
        "eventTime": round((index - start) * STEP, 1),
        "headline": headline(segment, kind, index),
        "focusId": segment.cars[lead].id if lead >= 0 else None,
        "source": {
            "chunk": CHUNK, "route": row["주행"], "segment": int(row["구간"]),
            "startSec": round(start * STEP, 1),
        },
        "note": NOTES.get(scene_id),
        "frames": build_frames(segment, start),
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
        cut_clip(source, folder / "video.mp4", scene["source"]["startSec"])
        subprocess.run(
            [find_ffmpeg(), "-v", "error", "-y", "-ss", str(scene["eventTime"]), "-i", str(folder / "video.mp4"),
             "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", str(folder / "thumb.jpg")],
            check=True,
        )
        return {key: scene[key] for key in ("id", "types", "title", "eventTime", "headline", "source")}

    with ThreadPoolExecutor(4) as pool:
        scenes = list(pool.map(export, SCENES))
    write_json(OUT / "index.json", {"summary": summary(data), "scenes": scenes}, indent=2)
    print(f"장면 {len(scenes)}개 → {OUT}")


if __name__ == "__main__":
    main()
