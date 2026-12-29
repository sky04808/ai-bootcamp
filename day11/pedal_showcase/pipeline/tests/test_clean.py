"""만든 값으로 정리 규칙을 하나씩 확인한다."""

import numpy as np

from clean import acceleration, clean_radar, find_lead, resample

GRID = np.arange(100) * 0.1
SPEED = np.full(100, 20.0)


def radar_rows(times, x, y, v_rel, address=1, new=0):
    rows = np.zeros((len(times), 7))
    rows[:, 0] = x
    rows[:, 1] = y
    rows[:, 2] = v_rel
    rows[:, 5] = address
    rows[0, 6] = new
    return np.asarray(times, float), rows


def run(*parts):
    t = np.concatenate([p[0] for p in parts])
    rows = np.concatenate([p[1] for p in parts])
    order = np.argsort(t, kind="stable")
    return clean_radar(t[order], rows[order], GRID, SPEED)


def seconds(start, end):
    return np.arange(start, end, 0.05)


def test_길게_빈_곳은_채우지_않는다():
    result = resample([0.0, 0.2, 1.0], [0.0, 2.0, 10.0], np.array([0.1, 0.5, 1.0]))
    assert result[0] == 1.0
    assert np.isnan(result[1])
    assert result[2] == 10.0


def test_감속도():
    accel = acceleration(20 - 3 * GRID)
    np.testing.assert_allclose(accel[5:-5], -3.0)


def test_새_물체_표시가_있으면_나눈다():
    cars = run(radar_rows(seconds(0, 3), 30, 0, 0), radar_rows(seconds(3, 6), 32.5, 0.9, 5, new=1))
    assert len(cars) == 2


def test_잠깐_끊긴_것은_잇는다():
    # 주소가 바뀌어도 예상 위치에 나타나면 같은 차다
    first = seconds(0, 3)
    second = seconds(3.4, 6)
    cars = run(
        radar_rows(first, 30 - first, 0, -1, address=1),
        radar_rows(second, 30 - second, 0, -1, address=2, new=1),
    )
    assert len(cars) == 1


def test_짧은_것과_멈춘_것은_버린다():
    short = radar_rows(seconds(0, 0.8), 30, 0, 0, address=1)
    parked = radar_rows(seconds(0, 3), 80 - 20 * seconds(0, 3), -6, -20, address=2)
    assert run(short, parked) == []


def test_중복은_오래_보인_것만_남긴다():
    long = radar_rows(seconds(0, 6), 30, 0, 0, address=1)
    copy = radar_rows(seconds(1, 4), 33, 0.3, 0.2, address=2)
    beside = radar_rows(seconds(1, 4), 30, 3.5, 0, address=3)
    cars = run(long, copy, beside)
    assert len(cars) == 2
    assert cars[0].x[20] == 30


def test_앞차가_없으면_비워_둔다():
    beside = radar_rows(seconds(0, 6), 20, 3.5, 0)
    lead, gap = find_lead(run(beside), len(GRID))
    assert (lead == -1).all()
    assert np.isnan(gap).all()


def test_앞차는_내_차로에서_가장_가까운_차다():
    cars = run(
        radar_rows(seconds(0, 6), 40, 0.2, 0, address=1),
        radar_rows(seconds(0, 6), 25, -1.0, 0, address=2),
        radar_rows(seconds(0, 6), 10, -3.5, 0, address=3),
    )
    lead, gap = find_lead(cars, len(GRID))
    assert gap[10] == 25
    assert cars[lead[10]].y[10] == -1.0
