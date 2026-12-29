import zipfile

from extract import extract

ROUTE = "Chunk_1/b0c9d2329ad1606b|2018-08-02--08-34-47/40/"


def make_zip(path):
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr(ROUTE + "global_pose/frame_times", b"times")
        archive.writestr(ROUTE + "video.hevc", b"video")
        archive.writestr(ROUTE + "raw_log.bz2", b"log")
        archive.writestr(ROUTE + "processed_log/CAN/raw_can/t", b"can")
        archive.writestr(ROUTE + "../../../evil/video.hevc", b"evil")


def saved_files(folder):
    return sorted(p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file())


def test_막대_문자를_바꾸고_필요한_파일만_꺼낸다(tmp_path):
    make_zip(tmp_path / "a.zip")
    out = tmp_path / "out"
    route = "b0c9d2329ad1606b_2018-08-02--08-34-47/40/"

    assert extract(tmp_path / "a.zip", out) == (1, 0)
    assert saved_files(out) == [route + "global_pose/frame_times"]

    # 다시 돌리면 이미 있는 파일은 건너뛴다
    assert extract(tmp_path / "a.zip", out, with_video=True) == (1, 1)
    assert saved_files(out) == [route + "global_pose/frame_times", route + "video.hevc"]
