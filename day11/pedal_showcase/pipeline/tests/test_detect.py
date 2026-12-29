"""만든 값으로 검출 규칙을 하나씩 확인한다."""

import csv
from pathlib import Path

import numpy as np
import pytest

from clean import Car, Segment, acceleration, find_lead
from detect import clip_start, detect, keep_judgments, save_csv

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


def test_급감속은_0_3초부터다():
    for length, expected in ((2, []), (3, [["brake"]])):
        segment = make()
        segment.accel[200:200 + length] = -3.0
        assert kinds(segment) == expected
    segment = make()
    segment.accel[200:220] = -2.99
    assert kinds(segment) == []


def test_근접은_1초부터이고_1_0초는_근접이_아니다():
    for length, gap_m, expected in ((9, 19.9, []), (10, 19.9, [["close"]]), (20, 20.0, [])):
        gap = np.full(N, 50.0)
        gap[200:200 + length] = gap_m
        assert kinds(make(cars=[(gap, 0)])) == expected


def test_자를_수_있는_경계():
    # 값은 0.0~59.9초에 있으므로 8.0초부터 52.9초까지만 자를 수 있다
    segment = make()
    assert [clip_start(segment, i, ["close"]) for i in (79, 80, 529, 530)] == [None, 0, 449, None]


def test_급감속은_앞이_모자라면_처음부터_자른다():
    segment = make()
    assert [clip_start(segment, i, ["brake"]) for i in (6, 79, 80, 529, 530)] == [0, 0, 0, 449, None]
    assert clip_start(segment, 6, ["cutin", "brake"]) is None


def test_급감속은_10km까지_나머지는_30km까지_찾는다():
    for speed, expected in ((11, [["brake"]]), (9, [])):
        segment = make(speed / 3.6)
        segment.accel[200:210] = -4.0
        assert kinds(segment) == expected
    assert kinds(make(29 / 3.6, cars=[(5.0, 0)])) == []


def judged_row(second, judgment="", number="close-01"):
    return {"번호": number, "종류": "근접", "주행": "a", "구간": "9", "초": second,
            "영상": "close-01.mp4", "판정": judgment, "메모": ""}


def test_Excel이_숫자를_바꿔도_판정이_남는다():
    new = {**judged_row(21.0), "구간": 9}
    assert keep_judgments([new], [judged_row("21", "맞음")])[0]["판정"] == "맞음"


def test_후보에서_밀려난_판정도_남긴다():
    old = [judged_row("30.0", "틀림"), judged_row("40.0")]
    rows = keep_judgments([judged_row(21.0)], old)
    assert [(r["번호"], r["초"], r["판정"]) for r in rows] == [
        ("close-01", 21.0, ""), ("제외", "30.0", "틀림")]


def test_사람이_추가한_열도_저장된다(tmp_path):
    old = [{**judged_row("21", "맞음"), "내 의견": "좋음"}, {**judged_row("30.0", "틀림"), "내 의견": "글쎄"}]
    path = tmp_path / "표.csv"
    save_csv(path, keep_judgments([{k: v for k, v in judged_row(21.0).items() if k not in ("판정", "메모")}], old))
    with open(path, encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))
    assert [(r["번호"], r["판정"], r["내 의견"]) for r in rows] == [
        ("close-01", "맞음", "좋음"), ("제외", "틀림", "글쎄")]
    assert [p.name for p in tmp_path.iterdir()] == ["표.csv"]


def test_판정이_없어도_추가한_열은_남는다():
    new = {k: v for k, v in judged_row(21.0).items() if k not in ("판정", "메모")}
    old = [{**judged_row("21"), "내 의견": "중요"}, {**judged_row("30.0"), "내 의견": ""}]
    rows = keep_judgments([new], old)
    assert [(r["초"], r["내 의견"], r["판정"]) for r in rows] == [(21.0, "중요", "")]


def test_파일이_열려_있으면_안내하고_원본을_지킨다(tmp_path, monkeypatch):
    path = tmp_path / "표.csv"
    save_csv(path, [judged_row(1.0)])
    before = path.read_bytes()

    def locked(self, target):
        raise PermissionError

    monkeypatch.setattr(Path, "replace", locked)
    with pytest.raises(SystemExit, match="Excel을 닫고"):
        save_csv(path, [judged_row(2.0)])
    assert path.read_bytes() == before
    assert [p.name for p in tmp_path.iterdir()] == ["표.csv"]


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
