"""실제 샘플 1분이 기획서 9장의 값과 맞는지 확인한다."""

from pathlib import Path

import numpy as np
import pytest

from clean import load, load_segment

SAMPLE = (
    Path(__file__).resolve().parents[2]
    / "raw/sample/b0c9d2329ad1606b_2018-08-02--08-34-47/40"
)
pytestmark = pytest.mark.skipif(not SAMPLE.exists(), reason="raw/sample에 샘플이 없음")


@pytest.fixture(scope="module")
def segment():
    return load_segment(SAMPLE)


def test_50초의_앞차_거리와_속도(segment):
    assert segment.gap[500] == pytest.approx(38, abs=1)
    assert segment.speed[500] * 3.6 == pytest.approx(64, abs=2)


def test_오른쪽에_주차된_차는_음수다():
    # 50초 영상에서 앞 45~70m 오른쪽 길가에 주차된 차들이 보인다 → 왼쪽이 +
    start = load(SAMPLE / "global_pose/frame_times")[0]
    t = load(SAMPLE / "processed_log/CAN/radar/t") - start
    radar = load(SAMPLE / "processed_log/CAN/radar/value")
    parked = (np.abs(t - 50) < 0.03) & (radar[:, 2] < -17) & (radar[:, 0] > 45) & (radar[:, 0] < 70)
    assert parked.sum() >= 3
    assert (radar[parked, 1] < -5).all()


def test_오른쪽_차로의_은색_차도_음수다(segment):
    # 15.2초 영상에서 가장 가까운 차는 오른쪽 차로의 은색 승용차다
    nearest = min((car for car in segment.cars if np.isfinite(car.x[152])), key=lambda c: c.x[152])
    assert nearest.x[152] == pytest.approx(21, abs=1)
    assert nearest.y[152] == pytest.approx(-2.8, abs=0.5)


def test_가장_센_감속과_짧은_차간_시간(segment):
    assert np.nanmin(segment.accel) == pytest.approx(-2.3, abs=0.2)
    assert np.nanmin(segment.thw) == pytest.approx(2.0, abs=0.2)
