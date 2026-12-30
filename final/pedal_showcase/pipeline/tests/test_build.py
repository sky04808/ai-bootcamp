"""만들어진 public/scenarios.json이 기획서 12장, 13장의 표와 맞는지 확인한다.

먼저 python pipeline/build.py를 실행해야 한다.
"""

import json
import math
from pathlib import Path

import pytest

PATH = Path(__file__).resolve().parents[2] / "public" / "scenarios.json"

# 번호: (구분, 개수, 기준 순간, 넘겨받기 한계, 처음 속도 km/h, 실제 최소 거리 m)
EXPECTED = {
    "8676": ("crash", 156, 15.5, None, 4, None),
    "8475": ("crash", 165, 16.4, None, 82, None),
    "8657": ("crash", 134, 13.3, None, 19, None),
    "8678": ("crash", 50, 4.9, None, 16, None),
    "8900": ("near", 135, 11.4, 1.7, 52, 1.9),
    "8991": ("near", 120, 9.6, 1.4, 63, 5.2),
    "8452": ("near", 162, 15.0, 4.5, 90, 2.7),
}


@pytest.fixture(scope="module")
def scenarios():
    return {s["id"]: s for s in json.loads(PATH.read_text(encoding="utf-8"))}


def test_상황은_7개이고_순서가_기획서와_같다(scenarios):
    assert list(scenarios) == list(EXPECTED)


@pytest.mark.parametrize("number", EXPECTED)
def test_기획서의_표와_같다(scenarios, number):
    kind, count, ref, latest, first_speed, min_gap = EXPECTED[number]
    s = scenarios[number]
    frames = s["frames"]
    assert s["kind"] == kind
    assert len(frames) == count
    assert s["refTime"] == ref
    assert s["latestTakeover"] == latest
    assert round(frames[0]["ego"] * 3.6) == first_speed
    if min_gap is not None:
        assert round(min(f["gap"] for f in frames), 1) == min_gap
        assert frames[round(ref * 10)]["gap"] == min(f["gap"] for f in frames)


@pytest.mark.parametrize("number", EXPECTED)
def test_값이_깨지지_않았다(scenarios, number):
    frames = scenarios[number]["frames"]
    for i, frame in enumerate(frames):
        assert frame["t"] == round(i * 0.1, 1)
        assert all(math.isfinite(frame[key]) for key in ("gap", "ego", "lead"))
        assert frame["gap"] > 0 and frame["ego"] >= 0 and frame["lead"] >= 0
        assert frame["gap"] < 150 and frame["ego"] < 40 and frame["lead"] < 40


def test_속도_추정은_8475뿐이다(scenarios):
    assert [n for n, s in scenarios.items() if s["speedEstimated"]] == ["8475"]


def test_안내_문구는_8678과_8452에만_있다(scenarios):
    assert [n for n, s in scenarios.items() if s["note"]] == ["8678", "8452"]


def test_충돌_기록은_거의_닿은_채로_끝난다(scenarios):
    for number, s in scenarios.items():
        if s["kind"] == "crash":
            assert s["frames"][-1]["gap"] < 1.0
