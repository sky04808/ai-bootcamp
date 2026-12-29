"""시간 비교 실험을 준비하고 채점한다. (기획서 17장)

사용법:
    python pipeline/experiment.py raw/chunk1              # experiment/에 목록과 실험 화면 만들기
    python pipeline/experiment.py --score 기록1.csv ...    # 참가자 기록 채점

먼저 drive.py로 experiment/A.mp4와 B.mp4를 만들어 둔다.
정답은 experiment/정답.csv(영상, 초, 종류, 확신, 메모)에 사람이 확인해 적는다.
"""

import csv
import json
import shutil
import sys
from pathlib import Path

import numpy as np

from clean import load
from clip import FPS

ROOT = Path(__file__).resolve().parents[1]
LENGTH = 10
# 영상 이름: (주행 이름의 끝부분, 첫 구간)
VIDEOS = {"A": ("2018-08-03--10-35-16", 7), "B": ("2018-08-02--16-41-38", 5)}
MATCH_TIME = 5.0      # 정답과 이 시간 안에 있으면 찾은 것으로 본다(초)


def video_time(frame_times, index, second):
    """index번째 구간의 second초가 합친 영상에서 몇 초인지 구한다.

    영상은 프레임을 1초에 20장씩 이어 붙인 것이다. 원본에 빠진 프레임이 있으면
    '구간 번호 × 60초'로는 어긋나므로, 가장 가까운 프레임이 몇 번째인지로 계산한다.
    """
    times = frame_times[index] - frame_times[index][0]
    before = sum(len(t) for t in frame_times[:index])
    return (before + int(np.abs(times - second).argmin())) / FPS


def find_events(rows, route, first, frame_times):
    """영상 안에서 검출된 장면. 틀린 후보와 자르기 불가도 빼지 않는다."""
    events = {}
    for row in rows:
        index = int(row["구간"]) - first
        if not row["주행"].endswith(route) or not 0 <= index < LENGTH:
            continue
        # 이름표가 둘인 장면은 표에 두 줄로 나온다. 차간 시간이 짧은 줄 하나만 쓴다
        key = index, row["초"]
        thw = float(row["차간 시간(초)"]) if row["차간 시간(초)"] else None
        old = events.get(key)
        if old and (thw is None or (old["thw"] is not None and old["thw"] <= thw)):
            continue
        events[key] = {
            "t": video_time(frame_times, index, float(row["초"])),
            # 사이트와 같은 이름을 쓴다(src/format.ts)
            "label": row["이름표"].replace("근접", "짧은 차간").replace("+", "·"),
            "gap": float(row["앞차 거리(m)"]) if row["앞차 거리(m)"] else None,
            "thw": thw,
        }
    return sorted(events.values(), key=lambda event: event["t"])


def score(marks, answers):
    """(찾은 정답 수, 잘못 고른 수). 하나씩만 짝지으며, 앞에서부터 맞추면 짝이 가장 많아진다."""
    marks, answers = sorted(marks), sorted(answers)
    i = j = found = 0
    while i < len(marks) and j < len(answers):
        if marks[i] < answers[j] - MATCH_TIME:
            i += 1
        elif marks[i] > answers[j] + MATCH_TIME:
            j += 1
        else:
            i, j, found = i + 1, j + 1, found + 1
    return found, len(marks) - found


def read_csv(path):
    # Excel에서 'CSV UTF-8'이 아닌 'CSV'로 저장하면 cp949가 된다
    data = Path(path).read_bytes()
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp949")
    return list(csv.DictReader(text.splitlines()))


def prepare(data):
    rows = read_csv(ROOT / "pipeline/events.csv")
    lists = {}
    for name, (route, first) in VIDEOS.items():
        folder = next(p for p in data.iterdir() if p.name.endswith(route))
        frame_times = [load(folder / str(first + i) / "global_pose/frame_times") for i in range(LENGTH)]
        lists[name] = find_events(rows, route, first, frame_times)
        print(f"{name}: 검출된 장면 {len(lists[name])}개")
    target = ROOT / "experiment"
    target.mkdir(exist_ok=True)
    text = json.dumps(lists, ensure_ascii=False, indent=1)
    (target / "events.js").write_text(f"const EVENTS = {text}\n", encoding="utf-8")
    shutil.copyfile(ROOT / "pipeline/experiment.html", target / "index.html")
    print("experiment/index.html")


def score_row(row, answers):
    """참가자 기록 한 줄을 채점한다. 애매한 정답은 찾지 못해도, 골라도 점수에 영향이 없다."""
    times = {"확실": [], "애매": []}
    for answer in answers:
        if answer["영상"].strip() == row["영상"]:
            times[answer["확신"].strip()].append(float(answer["초"]))
    marks = [float(mark) for mark in row["적은 시각(초)"].split()]
    found, _ = score(marks, times["확실"])
    _, wrong = score(marks, times["확실"] + times["애매"])
    return {
        **{name: row[name] for name in ("참가자", "방법", "영상", "걸린 시간(초)", "끝냄")},
        "정답 중 찾은 수": f"{found} / {len(times['확실'])}", "잘못 고른 수": wrong,
        "한마디": row["한마디"],
    }


def show_scores(paths):
    answers = read_csv(ROOT / "experiment/정답.csv")
    rows = [score_row(row, answers) for path in paths for row in read_csv(path)]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)


if __name__ == "__main__":
    if sys.argv[1] == "--score":
        show_scores(sys.argv[2:])
    else:
        prepare(Path(sys.argv[1]))
