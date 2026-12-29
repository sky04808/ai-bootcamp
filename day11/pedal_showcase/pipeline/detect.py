"""위험 장면 후보를 찾는다. (기획서 11장)

사용법:
    python pipeline/detect.py raw/chunk1            # 찾아서 표로 저장
    python pipeline/detect.py raw/chunk1 --clips    # 검토용 15초 영상도 만들기

결과:
    pipeline/events.csv       찾은 장면 전부 (자르기 불가 포함)
    pipeline/candidates.csv   종류별로 심한 순서 15개. 판정과 메모 칸을 사람이 채운다
    raw/review/               candidates.csv의 영상
"""

import argparse
import csv
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import numpy as np

from clean import STEP, load_segment
from clip import AFTER, BEFORE, cut_clip

MIN_SPEED = 30 / 3.6                       # 이보다 느리면 찾지 않는다(m/s)
BRAKE_SPEED = 10 / 3.6                     # 급감속만 이 속도까지 찾는다. 세게 밟으면 금방 느려지기 때문이다
MAX_STEER = 10                             # 이보다 핸들을 꺾었으면 찾지 않는다(도)
BRAKE_ACCEL, BRAKE_TIME = -3.0, 0.3        # 급감속
CLOSE_THW, CLOSE_TIME = 1.0, 1.0           # 앞차 근접
CUTIN_FROM, CUTIN_TO = 2.0, 1.2            # 끼어들기: 옆 거리(m)
CUTIN_TIME, CUTIN_GAP = 3.0, 40.0          # 끼어들기: 걸린 시간(초), 앞 거리(m)
MERGE_TIME = 5.0                           # 이 시간 안에 겹치면 한 장면(초)
TOP = 15

NAMES = {"cutin": "끼어들기", "brake": "급감속", "close": "근접"}
ROOT = Path(__file__).resolve().parents[1]


def runs(mask, min_time):
    """mask가 min_time 이상 이어진 구간의 (시작, 끝) 번호. 끝은 포함하지 않는다."""
    edges = np.flatnonzero(np.diff(np.concatenate([[0], mask.astype(int), [0]])))
    need = round(min_time / STEP)
    return [(a, b) for a, b in zip(edges[::2], edges[1::2]) if b - a >= need]


def merge_runs(found, values):
    """5초 안에 다시 나온 구간을 합치고, 값이 가장 작은 순간을 돌려준다."""
    merged = []
    for start, end in found:
        if merged and (start - merged[-1][1]) * STEP <= MERGE_TIME:
            merged[-1][1] = end
            merged[-1][2] += list(range(start, end))
        else:
            merged.append([start, end, list(range(start, end))])
    return [min(indexes, key=lambda i: values[i]) for _, _, indexes in merged]


def find_cutins(segment, valid):
    found = []
    for number, car in enumerate(segment.cars):
        side = np.abs(car.y)
        seen = np.flatnonzero(np.isfinite(side))
        for before, now in zip(seen[:-1], seen[1:]):
            if not (side[before] > CUTIN_TO >= side[now]):
                continue
            start = max(0, now - round(CUTIN_TIME / STEP))
            came_from_side = np.nanmax(side[start:now + 1]) >= CUTIN_FROM
            is_lead = segment.lead[now] == number and segment.gap[now] <= CUTIN_GAP
            if came_from_side and is_lead and valid[start:now + 1].all():
                found.append(int(now))
    found.sort()
    # 5초 안에 또 들어오면 차간 시간이 더 짧은 쪽만 남긴다
    kept = []
    for i in found:
        if kept and (i - kept[-1]) * STEP <= MERGE_TIME:
            if segment.thw[i] < segment.thw[kept[-1]]:
                kept[-1] = i
        else:
            kept.append(i)
    return kept


def detect(segment):
    """장면 목록. 한 장면은 {"index": 위험 순간 번호, "types": {종류: 그 종류의 순간 번호}}"""
    straight = np.abs(segment.steer) <= MAX_STEER
    valid = straight & (segment.speed >= MIN_SPEED)
    brake = straight & (segment.speed >= BRAKE_SPEED) & (segment.accel <= BRAKE_ACCEL)
    close = valid & (segment.thw < CLOSE_THW)
    found = {
        "cutin": find_cutins(segment, valid),
        "brake": merge_runs(runs(brake, BRAKE_TIME), segment.accel),
        "close": merge_runs(runs(close, CLOSE_TIME), segment.thw),
    }
    # 겹치면 원인이 되는 순간(끼어들기 → 급감속 → 근접 순)을 장면의 기준으로 삼는다
    scenes = []
    for kind, indexes in found.items():
        for i in indexes:
            for scene in scenes:
                near = abs(scene["index"] - i) * STEP <= MERGE_TIME + 1e-9
                if near and kind not in scene["types"]:
                    scene["types"][kind] = i
                    break
            else:
                scenes.append({"index": i, "types": {kind: i}})
    return sorted(scenes, key=lambda scene: scene["index"])


def clip_start(segment, index, types):
    """15초 장면이 시작하는 번호. 앞 8초와 뒤 7초가 모자라 자를 수 없으면 None.

    급감속은 앞이 모자라도 구간의 처음부터 자른다. 멈추는 과정이 순간 뒤에도 보이기 때문이다.
    """
    start = index - round(BEFORE / STEP)
    if start < 0 and list(types) == ["brake"]:
        start = 0
    end = max(index + round(AFTER / STEP), start + round((BEFORE + AFTER) / STEP))
    return start if start >= 0 and end < len(segment.t) else None


def analyze(folder):
    """구간 하나를 분석한다. 못 읽으면 이유를 돌려준다."""
    try:
        segment = load_segment(folder)
    except (OSError, ValueError, IndexError) as error:
        return folder, None, f"{type(error).__name__}: {error}"
    rows = []
    for scene in detect(segment):
        time = round(float(segment.t[scene["index"]]), 1)
        start = clip_start(segment, scene["index"], scene["types"])
        rows.append({
            "folder": folder,
            "time": time,
            "types": scene["types"],
            "start": None if start is None else round(start * STEP, 1),
            "values": {
                kind: {
                    "speed": segment.speed[i], "accel": segment.accel[i],
                    "gap": segment.gap[i], "thw": segment.thw[i],
                }
                for kind, i in scene["types"].items()
            },
        })
    return folder, rows, len(segment.t) * STEP


def severity(scene, kind):
    """작을수록 심하다. 끼어들기는 차간 시간이 짧은 순서."""
    return scene["values"][kind]["accel" if kind == "brake" else "thw"]


def number(value, digits):
    return "" if np.isnan(value) else f"{value:.{digits}f}"


def to_row(scene, kind):
    route, segment = scene["folder"].parent.name, int(scene["folder"].name)
    total = int(segment * 60 + scene["time"])
    value = scene["values"][kind]
    return {
        "종류": NAMES[kind],
        "이름표": "+".join(NAMES[k] for k in NAMES if k in scene["types"]),
        "주행": route,
        "구간": segment,
        "초": scene["time"],
        "주행 위치": f"{total // 60}:{total % 60:02d}",
        "속도(km/h)": number(value["speed"] * 3.6, 1),
        "감속도(m/s2)": number(value["accel"], 2),
        "앞차 거리(m)": number(value["gap"], 1),
        "차간 시간(초)": number(value["thw"], 2),
        "자르기": "자르기 불가" if scene["start"] is None else "가능",
    }


def save_csv(path, rows):
    # 사람이 열을 추가했을 수 있어 모든 행의 열을 모은다
    fields = list(dict.fromkeys(name for row in rows for name in row))
    # 저장하다 멈춰도 원래 파일이 남도록 다른 이름으로 다 쓴 뒤에 바꾼다
    temp = path.with_name(path.name + ".tmp")
    # Excel에서 한글이 깨지지 않도록 utf-8-sig로 저장한다
    with open(temp, "w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=fields, restval="")
        writer.writeheader()
        writer.writerows(rows)
    try:
        temp.replace(path)
    except PermissionError:
        temp.unlink()
        raise SystemExit(f"{path.name} 파일이 열려 있어 저장하지 못했습니다. Excel을 닫고 다시 실행하세요.") from None


def row_key(row):
    # Excel로 저장하면 21.0이 21로 바뀔 수 있어 숫자로 비교한다
    return row["종류"], row["주행"], int(row["구간"]), round(float(row["초"]), 1)


def keep_judgments(rows, old_rows):
    """사람이 적은 판정과 메모를 새 표로 옮긴다.

    새 후보에서 밀려난 장면도 사람이 적은 것이 있으면 번호를 "제외"로 바꿔 맨 아래에 남긴다.
    """
    made = {name for row in rows for name in row} - {"판정", "메모"}
    # 사람이 추가한 열도 함께 옮긴다. 열보다 칸이 많은 행의 남는 값(None)은 뺀다
    judged = {row_key(row): {k: v for k, v in row.items() if k is not None}
              for row in old_rows if any(v for k, v in row.items() if k and k not in made)}
    result = []
    for row in rows:
        old = judged.pop(row_key(row), {})
        extra = {name: value for name, value in old.items() if name not in row}
        result.append({**row, **extra, "판정": old.get("판정", ""), "메모": old.get("메모", "")})
    return result + [{**row, "번호": "제외", "영상": ""} for row in judged.values()]


def main():
    parser = argparse.ArgumentParser(description="위험 장면 후보를 찾는다")
    parser.add_argument("data", type=Path)
    parser.add_argument("--clips", action="store_true", help="검토용 영상도 만든다")
    args = parser.parse_args()

    folders = sorted(
        (p.parent.parent for p in args.data.glob("*/*/global_pose/frame_times")),
        key=lambda p: (p.parent.name, int(p.name)),
    )
    with ProcessPoolExecutor() as pool:
        results = list(pool.map(analyze, folders, chunksize=4))
    skipped = [(folder, info) for folder, rows, info in results if rows is None]
    scenes = [scene for _, rows, _ in results if rows for scene in rows]
    minutes = sum(info for _, rows, info in results if rows is not None) / 60
    print(f"분석한 주행 {minutes:.0f}분, 구간 {len(folders) - len(skipped)}개, 건너뛴 구간 {len(skipped)}개")
    for folder, reason in skipped:
        print("  건너뜀:", folder, reason)
    print(f"찾은 장면 {len(scenes)}개")
    if not scenes:
        return

    save_csv(ROOT / "pipeline/events.csv",
             [to_row(scene, kind) for scene in scenes for kind in scene["types"]])

    path = ROOT / "pipeline/candidates.csv"
    old_rows = []
    if path.exists():
        with open(path, encoding="utf-8-sig", newline="") as file:
            old_rows = list(csv.DictReader(file))

    rows, clips = [], {}
    for kind, name in NAMES.items():
        same = [scene for scene in scenes if kind in scene["types"]]
        usable = sorted((s for s in same if s["start"] is not None), key=lambda s: severity(s, kind))
        print(f"{name}: {len(same)}개 (자를 수 있는 것 {len(usable)}개)")
        for rank, scene in enumerate(usable[:TOP], 1):
            # 이름표가 둘인 장면은 영상 하나를 같이 쓴다
            video = clips.setdefault((scene["folder"], scene["start"]), f"{kind}-{rank:02d}.mp4")
            rows.append({"번호": f"{kind}-{rank:02d}", **to_row(scene, kind), "영상": video})
    # 다시 돌려도 사람이 적은 판정은 지우지 않는다
    rows = keep_judgments(rows, old_rows)
    if not rows:
        print("자를 수 있는 후보가 없음")
        return
    save_csv(path, rows)

    if args.clips:
        def cut(item):
            (folder, start), video = item
            cut_clip(folder / "video.hevc", ROOT / "raw/review" / video, start)

        with ThreadPoolExecutor(4) as pool:
            list(pool.map(cut, clips.items()))
        print(f"검토용 영상 {len(clips)}개 → raw/review")


if __name__ == "__main__":
    main()
