"""public/scenes에 만든 장면 파일을 검사한다."""

import json
import subprocess
from pathlib import Path

import pytest

from clip import find_ffmpeg

OUT = Path(__file__).resolve().parents[2] / "public/scenes"
INDEX = OUT / "index.json"
IDS = [s["id"] for s in json.loads(INDEX.read_text(encoding="utf-8"))["scenes"]] if INDEX.exists() else []


def read(scene_id):
    return json.loads((OUT / scene_id / "scene.json").read_text(encoding="utf-8"))


def test_장면이_10개다():
    assert len(IDS) == len(set(IDS)) == 10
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
def test_8초가_위험_순간이다(scene_id):
    scene = read(scene_id)
    frame = scene["frames"][80]
    kind = scene_id.split("-")[0]
    assert kind in scene["types"]
    assert scene["headline"]["value"] == frame["accel" if kind == "brake" else "thw"]
    assert scene["focusId"] == frame["leadId"]
