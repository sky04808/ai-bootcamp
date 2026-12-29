"""public/scenes에 만든 장면 파일을 검사한다."""

import json
import subprocess
from pathlib import Path

import numpy as np
import pytest

import export
from clip import find_ffmpeg
from detect import detect
from test_detect import N, make, side_move

OUT = Path(__file__).resolve().parents[2] / "public/scenes"
INDEX = OUT / "index.json"
IDS = [s["id"] for s in json.loads(INDEX.read_text(encoding="utf-8"))["scenes"]] if INDEX.exists() else []


def read(scene_id):
    return json.loads((OUT / scene_id / "scene.json").read_text(encoding="utf-8"))


def test_겹친_장면은_고른_종류의_순간이_8초다(monkeypatch, tmp_path):
    # 20초쯤 끼어든 뒤 22초에 가장 가까워지는 장면
    gap = np.full(N, 18.0)
    gap[220] = 12
    segment = make(cars=[(gap, side_move(200, 10))])
    found = detect(segment)[0]
    assert found["types"]["cutin"] != found["types"]["close"]
    monkeypatch.setattr(export, "load_segment", lambda folder: segment)
    row = {"주행": "a", "구간": "1", "초": str(found["index"] / 10)}
    for scene_id in ("cutin-01", "close-01"):
        monkeypatch.setitem(export.SCENES, scene_id, "시험")
        scene = export.build_scene(scene_id, row, tmp_path)
        moment = found["types"][scene_id.split("-")[0]] / 10
        assert scene["frames"][80]["thw"] == scene["headline"]["value"]
        assert scene["source"]["startSec"] == pytest.approx(moment - 8)


def test_빠진_프레임이_있는_장면은_거절한다():
    full = 100 + np.arange(1200) / 20
    export.check_frames(full, 10.0)
    export.check_frames(np.delete(full, 700), 10.0)            # 장면 뒤에서 빠진 것은 상관없다
    export.check_frames(np.delete(full, 100), 10.0)            # 한 장(0.05초)은 괜찮다
    for missing in (range(100, 110), range(300, 310)):         # 장면 앞, 장면 안
        with pytest.raises(ValueError):
            export.check_frames(np.delete(full, missing), 10.0)


def test_되살린_차는_기록이_있는_시간에만_나온다(tmp_path):
    folder = tmp_path / "processed_log/CAN/radar"
    folder.mkdir(parents=True)
    (tmp_path / "global_pose").mkdir()
    t = np.arange(0, 60, 0.05)
    radar = np.zeros((len(t), 7))
    radar[:, 0], radar[:, 5] = 10.0, 7
    for path, values in ((folder / "t", t + 50), (folder / "value", radar),
                         (tmp_path / "global_pose/frame_times", 50 + np.arange(1200) / 20)):
        with open(path, "wb") as file:
            np.save(file, values)
    before = make(cars=[(30.0, 0)])
    after = export.restore_car(before, tmp_path, [(7, 1.0, 2.0)])
    assert np.isfinite(after.cars[-1].x[10:21]).all()
    assert np.isnan(after.cars[-1].x[30:]).all()
    assert (after.gap[15], after.gap[100], after.thw[15], after.thw[100]) == (10, 30, 0.5, 1.5)


def test_장면이_11개다():
    assert len(IDS) == len(set(IDS)) == 11
    assert sorted(p.name for p in OUT.iterdir() if p.is_dir()) == sorted(IDS)


@pytest.mark.parametrize("scene_id", IDS)
def test_영상은_15초_300장이다(scene_id):
    ffprobe = Path(find_ffmpeg()).with_name("ffprobe" + Path(find_ffmpeg()).suffix)
    result = subprocess.run(
        [str(ffprobe), "-v", "error", "-count_frames", "-select_streams", "v",
         "-show_entries", "stream=nb_read_frames,duration", "-of", "json",
         str(OUT / scene_id / "video.mp4")],
        check=True, capture_output=True, text=True,
    )
    stream = json.loads(result.stdout)["streams"][0]
    assert int(stream["nb_read_frames"]) == 300
    assert float(stream["duration"]) == pytest.approx(15)
    assert (OUT / scene_id / "thumb.jpg").stat().st_size > 1000


@pytest.mark.parametrize("scene_id", IDS)
def test_값은_151개이고_빈_곳이_0이_아니다(scene_id):
    scene = read(scene_id)
    frames = scene["frames"]
    assert [f["t"] for f in frames] == [round(i * 0.1, 1) for i in range(151)]
    for frame in frames:
        assert frame["speed"] is not None and frame["accel"] is not None
        cars = {car["id"]: car for car in frame["cars"]}
        assert all(car["x"] > 0 for car in cars.values())
        if frame["leadId"] is None:
            assert frame["gap"] is None and frame["thw"] is None
        else:
            assert frame["gap"] == cars[frame["leadId"]]["x"] > 0
            assert frame["thw"] is None or frame["thw"] > 0


@pytest.mark.parametrize("scene_id", IDS)
def test_eventTime이_위험_순간이다(scene_id):
    scene = read(scene_id)
    # 원본이 급브레이크 직전에 시작하는 brake-01만 8초보다 앞이다
    assert scene["eventTime"] == (0.6 if scene_id == "brake-01" else 8)
    frame = scene["frames"][round(scene["eventTime"] * 10)]
    kind = scene_id.split("-")[0]
    assert kind in scene["types"]
    assert scene["headline"]["value"] == frame["accel" if kind == "brake" else "thw"]
    assert scene["focusId"] == frame["leadId"]
