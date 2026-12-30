"""100-Car 기록에서 상황 7개를 뽑아 public/scenarios.json을 만든다. (기획서 13장)

실행: python pipeline/build.py
원본: raw/100car/crash.txt      (HundredCar_Crash_Public_Compiled.txt)
      raw/100car/nearcrash.txt  (HundredCar_NearCrash_Public_Compiled.txt)
"""

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "raw" / "100car"
OUT = ROOT / "public" / "scenarios.json"

MPH = 0.44704  # 1mph = 0.44704m/s
FOOT = 0.3048  # 1ft = 0.3048m
G = 9.8
STEP = 0.1  # 기록 간격(초)

# 원본의 열 번호(0부터 셈)
TRIP, SYNC, SPEED, ACCEL = 0, 1, 4, 9
RADAR_ID, RADAR_RANGE, RADAR_RATE = 20, 34, 48  # 각각 7칸씩
MIN_COLUMNS = 55

HARD_BRAKE = -3.0  # 이보다 센 감속이 3개(0.3초) 이어지면 운전자가 세게 밟은 것으로 본다(m/s²)

# 상황마다: 원본 파일, 앞차의 레이더 번호, 사용할 순번(sync)의 처음과 끝
SCENARIOS = [
    {
        "id": "8676", "kind": "crash", "file": "crash.txt", "target": 172, "sync": (21832, 21987),
        "title": "졸음운전 추돌",
        "story": "가다 서다 하는 고속도로에서 운전자가 잠든 사이 앞차가 멈췄고, 그대로 앞차를 들이받았습니다.",
    },
    {
        "id": "8475", "kind": "crash", "file": "crash.txt", "target": 86, "sync": (2956, 3120),
        "title": "물건을 찾다가 추돌",
        "story": "운전자가 물건을 찾느라 앞을 보지 않는 사이 앞차가 속도를 줄여 멈췄습니다. 뒤늦게 봤지만 멈추지 못했습니다.",
    },
    {
        "id": "8657", "kind": "crash", "file": "crash.txt", "target": 7, "sync": (36, 169),
        "title": "아래를 보다가 추돌",
        "story": "운전자가 아래를 내려다보는 사이 앞차가 차로에서 멈췄고, 앞차를 들이받았습니다.",
    },
    {
        "id": "8678", "kind": "crash", "file": "crash.txt", "target": 66, "sync": (10824, 10873),
        "title": "옆을 살피다가 추돌",
        "story": "양보 표지에서 우회전하려고 왼쪽에서 오는 차를 살피는 사이 앞차가 멈췄고, 그대로 앞차를 들이받았습니다.",
        "note": "레이더가 앞차를 충돌 5초 전부터 잡아서 기록이 짧습니다. 그보다 앞은 볼 수 없습니다.",
    },
    {
        "id": "8900", "kind": "near", "file": "nearcrash.txt", "target": 18, "sync": (21532, 21666),
        "title": "진입로에서 뒷자리를 보는 사이",
        "story": "진입로에서 운전자가 뒷자리 사람을 돌아보는 사이 앞차가 멈췄습니다. 급브레이크로 겨우 멈췄습니다.",
    },
    {
        "id": "8991", "kind": "near", "file": "nearcrash.txt", "target": 152, "sync": (3712, 3831),
        "title": "통화하며 차로를 바꾸다가",
        "story": "운전자가 통화하며 앞차를 따라 차로를 바꿨는데, 앞차가 느려진 것을 늦게 알아채고 급브레이크를 밟았습니다.",
    },
    {
        "id": "8452", "kind": "near", "file": "nearcrash.txt", "target": 207, "sync": (21440, 21601),
        "title": "고속도로에서 앞차가 급하게 멈춤",
        "story": "고속도로에서 앞차가 예상보다 빠르게 속도를 줄여 잠시 멈췄습니다. 운전자는 브레이크를 세게 밟아 피했습니다.",
        "note": "5초 전에는 운전자가 이미 약하게 브레이크를 밟고 있었습니다. 그때 넘겨받은 결과에는 운전자가 줄여 둔 속도가 들어 있습니다.",
    },
]


def number(text):
    """빈 칸은 None, 나머지는 숫자"""
    return float(text) if text.strip() else None


def read_rows(path, trip, first, last):
    """한 사건에서 순번이 first~last인 줄만 읽는다. 열이 부족한 줄은 건너뛴다"""
    rows = []
    with open(path, encoding="utf-8-sig", newline="") as file:
        for row in csv.reader(file):
            if len(row) < MIN_COLUMNS or row[TRIP] != trip:
                continue
            if first <= int(float(row[SYNC])) <= last:
                rows.append(row)
    return rows


def find_lead(row, target):
    """앞차가 레이더 7칸 중 어디에 있든 찾아 (거리 m, 상대 속도 m/s)를 준다"""
    for slot in range(7):
        if number(row[RADAR_ID + slot]) == target:
            gap = number(row[RADAR_RANGE + slot]) * FOOT
            rate = number(row[RADAR_RATE + slot]) * FOOT
            # 상대 속도가 정확히 0이면 상대 속도만 빈값으로 본다
            return gap, (None if rate == 0 else rate)
    return None, None


def fill(values):
    """빈 곳을 앞뒤 값으로 잇는다. 맨 앞과 맨 뒤의 빈 곳은 가장 가까운 값으로 채운다"""
    known = [i for i, value in enumerate(values) if value is not None]
    filled = list(values)
    for i, value in enumerate(values):
        if value is not None:
            continue
        before = max((k for k in known if k < i), default=None)
        after = min((k for k in known if k > i), default=None)
        if before is None:
            filled[i] = values[after]
        elif after is None:
            filled[i] = values[before]
        else:
            ratio = (i - before) / (after - before)
            filled[i] = values[before] + (values[after] - values[before]) * ratio
    return filled


def smooth(values):
    """그 값과 앞뒤 2개씩의 평균. 처음과 끝에서는 있는 값만 쓴다. 0보다 작으면 0"""
    result = []
    for i in range(len(values)):
        window = values[max(0, i - 2) : i + 3]
        result.append(max(0.0, sum(window) / len(window)))
    return result


def estimate_speed(rate, accel):
    """속도계 기록이 없을 때: 끝에서 8번째에 앞차가 멈춰 있다고 보고 가속도를 더해 구한다"""
    count = len(rate)
    start = count - 8
    speed = [0.0] * count
    speed[start] = abs(rate[start])
    for i in range(start + 1, count):
        speed[i] = speed[i - 1] + accel[i] * STEP
    for i in range(start - 1, -1, -1):
        speed[i] = speed[i + 1] - accel[i + 1] * STEP
    return speed


def find_hard_brake(accel):
    """감속이 HARD_BRAKE 이하인 값이 3개 이어지는 첫 위치. 없으면 None"""
    for i in range(len(accel) - 2):
        if all(value <= HARD_BRAKE for value in accel[i : i + 3]):
            return i
    return None


def build(item):
    rows = read_rows(RAW / item["file"], item["id"], *item["sync"])
    found = [find_lead(row, item["target"]) for row in rows]
    gap = fill([g for g, _ in found])
    rate = fill([r for _, r in found])
    accel = [(number(row[ACCEL]) or 0.0) * G for row in rows]

    raw_speed = [number(row[SPEED]) for row in rows]
    has_speed = any(value is not None and value >= 0 for value in raw_speed)
    if has_speed:
        ego = fill([None if value is None or value < 0 else value * MPH for value in raw_speed])
    else:
        ego = estimate_speed(rate, accel)
    lead = [max(0.0, e + r) for e, r in zip(ego, rate)]
    ego, lead = smooth(ego), smooth(lead)

    if item["kind"] == "crash":
        ref = len(rows) - 1  # 충돌은 기록의 마지막
        latest = None
    else:
        ref = min(range(len(gap)), key=lambda i: gap[i])  # 앞차와 가장 가까웠던 순간
        brake = find_hard_brake(accel)
        latest = round((ref - brake) * STEP, 1)

    return {
        "id": item["id"],
        "kind": item["kind"],
        "title": item["title"],
        "story": item["story"],
        "note": item.get("note"),  # 이 상황에서만 알려야 할 점
        "speedEstimated": not has_speed,
        "refTime": round(ref * STEP, 1),
        "latestTakeover": latest,
        "frames": [
            {"t": round(i * STEP, 1), "gap": round(gap[i], 3), "ego": round(ego[i], 3), "lead": round(lead[i], 3)}
            for i in range(len(rows))
        ],
    }


def main():
    scenarios = [build(item) for item in SCENARIOS]
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(scenarios, ensure_ascii=False, allow_nan=False), encoding="utf-8", newline="\n")
    print("번호 | 개수 | 기준 순간 | 넘겨받기 한계 | 처음 속도 | 최고 속도 | 최소 거리")
    for s in scenarios:
        frames = s["frames"]
        print(
            f"{s['id']} | {len(frames)} | {s['refTime']}초 | {s['latestTakeover']} | "
            f"{frames[0]['ego'] * 3.6:.0f}km/h{' (추정)' if s['speedEstimated'] else ''} | "
            f"{max(f['ego'] for f in frames) * 3.6:.0f}km/h | {min(f['gap'] for f in frames):.1f}m"
        )


if __name__ == "__main__":
    main()
