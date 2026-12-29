import numpy as np

from experiment import find_events, score, video_time


def test_빠진_프레임이_있어도_영상_시각이_맞다():
    full = np.arange(1200) / 20
    short = np.delete(full, range(100, 110))      # 5.0초부터 0.5초가 빠진 구간
    assert video_time([full, full], 1, 10.0) == 70.0
    assert video_time([short, full], 1, 10.0) == 69.5
    assert video_time([short, full], 0, 10.0) == 9.5
    assert video_time([full + 1000], 0, 10.0) == 10.0


def row(segment, second, thw, label="근접", route="x_주행"):
    return {"주행": route, "구간": str(segment), "초": second, "이름표": label,
            "앞차 거리(m)": "10.0", "차간 시간(초)": thw}


def test_영상_안의_장면만_한_번씩_나온다():
    times = [np.arange(1200) / 20] * 10
    rows = [row(4, "59.0", "0.5"), row(5, "1.0", "0.7", "끼어들기+근접"), row(5, "1.0", "0.6", "끼어들기+근접"),
            row(14, "59.0", ""), row(15, "0.0", "0.5"), row(5, "2.0", "0.5", route="다른")]
    events = find_events(rows, "주행", 5, times)
    assert [(e["t"], e["label"], e["thw"]) for e in events] == [(1.0, "끼어들기·근접", 0.6), (599.0, "근접", None)]


def test_채점():
    assert score([10, 100], [12, 200]) == (1, 1)
    assert score([10, 11], [12]) == (1, 1)         # 정답 하나를 두 번 찾은 것으로 세지 않는다
    assert score([5.0], [10.0]) == (1, 0)
    assert score([4.9], [10.0]) == (0, 1)
    assert score([], [10]) == (0, 0)
