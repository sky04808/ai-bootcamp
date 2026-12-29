"""1분 구간 하나를 읽어 0.1초 간격으로 맞추고 레이더를 정리한다. (기획서 10장)

사용법:
    python pipeline/clean.py raw/sample/{주행}/{번호}

좌표: x = 앞 거리(m), y = 왼쪽 거리(m, 왼쪽이 +), 속도는 m/s
"""

import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np

STEP = 0.1          # 맞출 시간 간격(초)
MAX_GAP = 0.3       # 이보다 길게 비면 채우지 않는다(초)

SPLIT_X, SPLIT_Y = 3.0, 1.0                    # 나누기: 이만큼 넘게 튀면 다른 물체
LINK_TIME = 0.5                                # 잇기: 끊긴 뒤 기다리는 시간(초)
LINK_X, LINK_Y, LINK_V = 2.0, 1.0, 2.0         # 잇기: 예상 위치와의 차이
MIN_LIFE = 1.0                                 # 이보다 짧게 보인 것은 버린다(초)
STOPPED_SPEED = 3.0                            # 이 속도 이하면 멈춘 것으로 본다(m/s)
SAME_X, SAME_Y, SAME_V = 4.0, 1.0, 1.5         # 중복 합치기
LEAD_Y = 1.5                                   # 앞차로 보는 옆 거리(m)

# 레이더 원본의 열 번호
X, Y, V_REL, ADDRESS, NEW = 0, 1, 2, 5, 6


@dataclass
class Car:
    id: str
    x: np.ndarray      # 앞 거리. 안 보이는 시간은 NaN
    y: np.ndarray      # 왼쪽 거리
    v: np.ndarray      # 이 차의 속도 (내 속도 + 상대 속도)


@dataclass
class Segment:
    t: np.ndarray          # 0.0, 0.1, 0.2 ...
    speed: np.ndarray
    accel: np.ndarray
    steer: np.ndarray
    cars: list             # Car 목록
    lead: np.ndarray       # 앞차가 cars의 몇 번째인지. 없으면 -1
    gap: np.ndarray        # 앞차 거리. 없으면 NaN
    thw: np.ndarray        # 차간 시간. 없으면 NaN


def load(path):
    with open(path, "rb") as file:
        return np.load(file)


def resample(t, values, grid):
    """grid 시각의 값을 직선으로 이어 구한다. 0.3초 넘게 빈 곳은 NaN."""
    t, values = np.asarray(t, float), np.asarray(values, float)
    if len(t) == 0:
        return np.full(len(grid), np.nan)
    result = np.interp(grid, t, values)
    after = np.searchsorted(t, grid, side="left")
    before = np.searchsorted(t, grid, side="right") - 1
    inside = (before >= 0) & (after < len(t))
    distance = np.where(
        inside,
        t[np.minimum(after, len(t) - 1)] - t[np.maximum(before, 0)],
        # 기록이 시작하기 전이나 끝난 뒤는 가장 가까운 값까지의 거리로 판단한다
        np.maximum(t[0] - grid, grid - t[-1]),
    )
    result[distance > MAX_GAP + 1e-9] = np.nan
    return result


def acceleration(speed):
    """0.5초 이동 평균을 낸 뒤 변화율을 구한다."""
    padded = np.pad(speed, 2, constant_values=np.nan)
    windows = np.lib.stride_tricks.sliding_window_view(padded, 5)
    count = np.isfinite(windows).sum(axis=1)
    smooth = np.nansum(windows, axis=1) / np.maximum(count, 1)
    smooth[~np.isfinite(speed)] = np.nan
    return np.gradient(smooth, STEP)


def split_tracks(t, radar):
    """1. 나누기: 같은 주소라도 끊기거나 튀면 다른 물체로 본다."""
    pieces = []
    for address in np.unique(radar[:, ADDRESS]):
        rows = radar[:, ADDRESS] == address
        time, data = t[rows], radar[rows]
        cut = (
            (data[1:, NEW] == 1)
            | (np.diff(time) > MAX_GAP)
            | (np.abs(np.diff(data[:, X])) > SPLIT_X)
            | (np.abs(np.diff(data[:, Y])) > SPLIT_Y)
        )
        for index in np.split(np.arange(len(time)), np.flatnonzero(cut) + 1):
            pieces.append((time[index], data[index][:, [X, Y, V_REL]]))
    return sorted(pieces, key=lambda piece: piece[0][0])


def link_tracks(pieces):
    """2. 잇기: 곧바로 예상 위치에 다시 나타나면 같은 물체로 본다."""
    tracks = []
    for time, data in pieces:
        best, best_cost = None, None
        for index, (old_time, old_data) in enumerate(tracks):
            wait = time[0] - old_time[-1]
            if not 0 < wait <= LINK_TIME:
                continue
            last_x, last_y, last_v = old_data[-1]
            dx = abs(data[0, 0] - (last_x + last_v * wait))
            dy = abs(data[0, 1] - last_y)
            dv = abs(data[0, 2] - last_v)
            if dx <= LINK_X and dy <= LINK_Y and dv <= LINK_V:
                cost = dx / LINK_X + dy / LINK_Y + dv / LINK_V
                if best is None or cost < best_cost:
                    best, best_cost = index, cost
        if best is None:
            tracks.append((time, data))
        else:
            old_time, old_data = tracks[best]
            tracks[best] = (np.concatenate([old_time, time]), np.concatenate([old_data, data]))
    return tracks


def merge_duplicates(cars):
    """5. 중복 합치기: 같은 자리에서 함께 움직이면 오래 보인 것만 남긴다.

    오래 보인 쪽이 안 보이는 시간은 지워지는 쪽의 값으로 채운다.
    """
    kept = []
    for car in sorted(cars, key=lambda c: -np.isfinite(c.x).sum()):
        for other in kept:
            both = np.isfinite(car.x) & np.isfinite(other.x)
            if (
                both.any()
                and np.median(np.abs(car.x - other.x)[both]) <= SAME_X
                and np.median(np.abs(car.y - other.y)[both]) <= SAME_Y
                and np.median(np.abs(car.v - other.v)[both]) <= SAME_V
            ):
                empty = ~np.isfinite(other.x)
                for name in ("x", "y", "v"):
                    getattr(other, name)[empty] = getattr(car, name)[empty]
                break
        else:
            kept.append(car)
    return kept


def clean_radar(t, radar, grid, speed):
    cars = []
    for time, data in link_tracks(split_tracks(t, radar)):
        if time[-1] - time[0] < MIN_LIFE:       # 3. 짧은 것 버리기
            continue
        x, y, v_rel = (resample(time, data[:, i], grid) for i in range(3))
        car = Car("", x, y, speed + v_rel)
        seen = np.isfinite(car.v)
        if not seen.any() or np.median(car.v[seen]) <= STOPPED_SPEED:   # 4. 멈춘 것 버리기
            continue
        car.x[~seen] = car.y[~seen] = np.nan
        cars.append(car)
    cars = merge_duplicates(cars)
    cars.sort(key=lambda c: np.flatnonzero(np.isfinite(c.x))[0])
    for number, car in enumerate(cars, 1):
        car.id = f"c{number}"
    return cars


def find_lead(cars, size):
    """옆 거리 1.5m 이내에서 가장 가까운 차. (번호, 거리)를 돌려준다."""
    if not cars:
        return np.full(size, -1), np.full(size, np.nan)
    x = np.array([car.x for car in cars])
    y = np.array([car.y for car in cars])
    ahead = np.isfinite(x) & (np.abs(np.nan_to_num(y, nan=np.inf)) <= LEAD_Y)
    distance = np.where(ahead, x, np.inf)
    nearest = distance.argmin(axis=0)
    gap = distance.min(axis=0)
    found = np.isfinite(gap)
    return np.where(found, nearest, -1), np.where(found, gap, np.nan)


def time_gap(gap, speed):
    """차간 시간. 거의 멈춰 있으면 의미 없이 커지므로 비워 둔다."""
    return np.where(speed > 1.0, gap / np.maximum(speed, 1.0), np.nan)


def load_segment(folder):
    folder = Path(folder)
    can = folder / "processed_log" / "CAN"
    frame_times = load(folder / "global_pose" / "frame_times")
    start = frame_times[0]
    count = int(round((frame_times[-1] - start) / STEP, 6)) + 1
    grid = np.arange(count) * STEP

    def sensor(name):
        t = load(can / name / "t") - start
        return t, load(can / name / "value")

    t, value = sensor("speed")
    speed = resample(t, value.reshape(-1), grid)
    t, value = sensor("steering_angle")
    steer = resample(t, value.reshape(-1), grid)
    t, radar = sensor("radar")
    cars = clean_radar(t, radar, grid, speed)
    lead, gap = find_lead(cars, count)
    return Segment(grid, speed, acceleration(speed), steer, cars, lead, gap, time_gap(gap, speed))


def main(folder):
    segment = load_segment(folder)
    print(f"차 {len(segment.cars)}대, 한 순간 평균 "
          f"{sum(np.isfinite(c.x).sum() for c in segment.cars) / len(segment.t):.1f}대")
    print(f"가장 센 감속 {np.nanmin(segment.accel):.2f}m/s²")
    if np.isfinite(segment.thw).any():
        print(f"가장 짧은 차간 시간 {np.nanmin(segment.thw):.2f}초")
    print("  초  속도(km/h)  앞차(m)  차간(초)")
    for i in range(0, len(segment.t), 50):
        gap = "—" if np.isnan(segment.gap[i]) else f"{segment.gap[i]:.1f}"
        thw = "—" if np.isnan(segment.thw[i]) else f"{segment.thw[i]:.2f}"
        print(f"{segment.t[i]:4.0f}  {segment.speed[i] * 3.6:9.1f}  {gap:>7}  {thw:>7}")


if __name__ == "__main__":
    main(sys.argv[1])
