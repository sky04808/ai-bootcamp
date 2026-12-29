"""만든 값으로 검출 규칙을 하나씩 확인한다."""

import numpy as np

from clean import Car, Segment, acceleration, find_lead
from detect import detect

N = 600


def make(speed=20.0, steer=0.0, cars=()):
    speed = np.broadcast_to(np.asarray(speed, float), N).copy()
    cars = [
        Car(f"c{i}", *(np.broadcast_to(np.asarray(v, float), N).copy() for v in (x, y, 20.0)))
        for i, (x, y) in enumerate(cars, 1)
    ]
    lead, gap = find_lead(cars, N)
    return Segment(np.arange(N) * 0.1, speed, acceleration(speed), np.full(N, float(steer)),
                   cars, lead, gap, gap / speed)


def braking(rate, start, length):
    """start부터 length 번 동안 rate로 줄어드는 속도"""
    change = np.zeros(N)
    change[start:start + length] = rate * 0.1
    return 25 + np.cumsum(change)


def side_move(start, length, first=3.5, last=0.0):
    return np.interp(np.arange(N), [start, start + length], [first, last])


def kinds(segment):
    return [sorted(scene["types"]) for scene in detect(segment)]


def test_급감속():
    assert kinds(make(braking(-4, 200, 15))) == [["brake"]]
    assert kinds(make(braking(-2.5, 200, 15))) == []


def test_근접은_1초_이상_이어져야_한다():
    gap = np.full(N, 50.0)
    gap[200:212] = 15
    assert kinds(make(cars=[(gap, 0)])) == [["close"]]
    gap[208:] = 50
    assert kinds(make(cars=[(gap, 0)])) == []


def test_끼어들기는_양쪽_모두_찾는다():
    for sign in (1, -1):
        scenes = detect(make(cars=[(30, sign * side_move(200, 20))]))
        assert [sorted(s["types"]) for s in scenes] == [["cutin"]]
        assert 200 < scenes[0]["index"] < 220


def test_끼어들기가_아닌_것():
    assert kinds(make(cars=[(30, side_move(200, 200))])) == []          # 너무 천천히
    assert kinds(make(cars=[(60, side_move(200, 20))])) == []           # 너무 멀리
    assert kinds(make(cars=[(30, side_move(200, 20)), (25, 0)])) == []  # 앞차가 따로 있음


def test_느리거나_굽은_길은_뺀다():
    cars = [(5, side_move(200, 20))]
    assert kinds(make(speed=8, cars=cars)) == []
    assert kinds(make(steer=12, cars=cars)) == []


def test_5초_안의_같은_종류는_하나로_합친다():
    near = braking(-4, 200, 8) + braking(-4, 240, 8) - 25
    far = braking(-4, 200, 8) + braking(-4, 300, 8) - 25
    assert len(detect(make(near))) == 1
    assert len(detect(make(far))) == 2


def test_겹친_종류는_이름표를_둘_다_붙인다():
    scenes = detect(make(cars=[(np.where(np.arange(N) < 230, 15, 40), side_move(200, 10))]))
    assert len(scenes) == 1
    assert sorted(scenes[0]["types"]) == ["close", "cutin"]
    assert scenes[0]["index"] == scenes[0]["types"]["cutin"]
