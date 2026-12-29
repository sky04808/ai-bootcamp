import numpy as np

from experiment import find_events, read_csv, score, score_row, video_time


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
    assert [(e["t"], e["label"], e["thw"]) for e in events] == [(1.0, "끼어들기·짧은 차간", 0.6), (599.0, "짧은 차간", None)]


def test_채점():
    assert score([10, 100], [12, 200]) == (1, 1)
    assert score([10, 11], [12]) == (1, 1)         # 정답 하나를 두 번 찾은 것으로 세지 않는다
    assert score([5.0], [10.0]) == (1, 0)
    assert score([4.9], [10.0]) == (0, 1)
    assert score([], [10]) == (0, 0)
    assert score([15, 10], [19, 14]) == (2, 0)     # 정답이 가까이 있어도 짝을 가장 많이 짓는다


def test_애매한_정답은_점수에_영향이_없다():
    answers = [{"영상": "A", "초": "10", "확신": "확실 "}, {"영상": "A", "초": "50", "확신": "애매"},
               {"영상": "B", "초": "90", "확신": "확실"}]
    row = {"참가자": "1", "방법": "영상만", "영상": "A", "걸린 시간(초)": "60", "끝냄": "예",
           "적은 시각(초)": "11.0 51.0 90.0", "한마디": "쉼표, 있음"}
    result = score_row(row, answers)
    assert (result["정답 중 찾은 수"], result["잘못 고른 수"]) == ("1 / 1", 1)
    assert score_row({**row, "적은 시각(초)": ""}, answers)["잘못 고른 수"] == 0


def test_Excel이_저장한_CSV도_읽는다(tmp_path):
    for encoding in ("utf-8-sig", "cp949"):
        path = tmp_path / "정답.csv"
        path.write_bytes('영상,메모\r\nA,"가, 나"\r\n'.encode(encoding))
        assert read_csv(path) == [{"영상": "A", "메모": "가, 나"}]
