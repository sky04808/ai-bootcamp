"""사진 폴더의 사진 이름을 '촬영날짜_순번' 형식으로 바꾸는 스크립트.

    예) IMG_2041.JPG -> 20261203_001.jpg

촬영날짜는 사진 안의 EXIF 정보(DateTimeOriginal)에서 읽습니다.
EXIF가 없으면 파일 수정 날짜를 대신 쓰고, 미리보기에 [수정일]로 표시합니다.
같은 날짜 안에서는 촬영 시각 순서로 001, 002 ... 번호를 붙입니다.

기본은 미리보기입니다. 실제로 바꾸려면 --apply 를 붙이세요.

    python rename_photos.py                 # 미리보기 (./사진)
    python rename_photos.py D:/폴더         # 다른 폴더 미리보기
    python rename_photos.py --apply         # 실제로 이름 변경
"""

import argparse
import struct
import sys
import unicodedata
import uuid
from datetime import datetime
from pathlib import Path

PHOTO_EXTS = {".jpg", ".jpeg", ".png", ".heic", ".webp", ".tif", ".tiff"}
DATE_FORMAT = "%Y%m%d"   # 이름 앞부분 날짜 형식 (예: 20261203)
DIGITS = 3               # 순번 자릿수 (001)


# ── EXIF 읽기 (외부 라이브러리 없이 JPEG만 지원) ──────────────────────
def _read_ifd(tiff: bytes, offset: int, endian: str) -> dict:
    """IFD 하나를 읽어 {태그: (타입, 개수, 값/오프셋 원본 4바이트)} 로 돌려준다."""
    entries = {}
    (count,) = struct.unpack_from(endian + "H", tiff, offset)
    for i in range(count):
        pos = offset + 2 + i * 12
        tag, typ, n = struct.unpack_from(endian + "HHI", tiff, pos)
        entries[tag] = (typ, n, tiff[pos + 8:pos + 12])
    return entries


def _ascii_value(tiff: bytes, entry, endian: str) -> str:
    typ, n, raw = entry
    data = raw[:n] if n <= 4 else tiff[struct.unpack(endian + "I", raw)[0]:][:n]
    return data.split(b"\0")[0].decode("ascii", "ignore")


def exif_datetime(path: Path):
    """JPEG의 EXIF 촬영 시각을 datetime으로. 없거나 읽을 수 없으면 None."""
    try:
        data = path.read_bytes()
        if data[:2] != b"\xff\xd8":
            return None
        pos = 2
        while pos + 4 <= len(data) and data[pos] == 0xFF:
            marker = data[pos + 1]
            (size,) = struct.unpack_from(">H", data, pos + 2)
            if marker == 0xE1 and data[pos + 4:pos + 10] == b"Exif\0\0":
                tiff = data[pos + 10:pos + 2 + size]
                endian = "<" if tiff[:2] == b"II" else ">"
                (ifd0_off,) = struct.unpack_from(endian + "I", tiff, 4)
                ifd0 = _read_ifd(tiff, ifd0_off, endian)
                text = None
                if 0x8769 in ifd0:  # Exif 하위 IFD
                    sub_off = struct.unpack(endian + "I", ifd0[0x8769][2])[0]
                    sub = _read_ifd(tiff, sub_off, endian)
                    if 0x9003 in sub:  # DateTimeOriginal
                        text = _ascii_value(tiff, sub[0x9003], endian)
                if not text and 0x0132 in ifd0:  # DateTime
                    text = _ascii_value(tiff, ifd0[0x0132], endian)
                return datetime.strptime(text.strip(), "%Y:%m:%d %H:%M:%S") if text else None
            if marker == 0xDA:  # 이미지 데이터 시작: 더 볼 필요 없음
                break
            pos += 2 + size
    except (OSError, struct.error, ValueError, IndexError):
        pass
    return None
# ────────────────────────────────────────────────────────────────────


def taken_at(path: Path):
    dt = exif_datetime(path)
    if dt:
        return dt, "EXIF"
    return datetime.fromtimestamp(path.stat().st_mtime), "수정일"


def plan(root: Path):
    photos = [p for p in root.iterdir()
              if p.is_file() and p.suffix.lower() in PHOTO_EXTS and not p.name.startswith(".")]
    info = sorted(((taken_at(p), p) for p in photos), key=lambda x: (x[0][0], x[1].name.lower()))
    sources = {p for _, p in info}

    moves, used, seq = [], set(), {}
    for (dt, source), src in info:
        day = dt.strftime(DATE_FORMAT)
        while True:
            seq[day] = seq.get(day, 0) + 1
            dest = root / f"{day}_{seq[day]:0{DIGITS}d}{src.suffix.lower()}"
            # 이번에 이름이 바뀌지 않는 다른 파일이 그 이름을 쓰고 있으면 다음 번호로
            taken_by_other = dest.exists() and dest not in sources
            if dest not in used and not taken_by_other:
                break
        used.add(dest)
        moves.append((src, dest, dt, source))
    return moves


def display_width(text: str) -> int:
    return sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in text)


def apply(moves):
    """A->B, B->A 처럼 서로 이름이 겹쳐도 안전하도록 임시 이름을 거쳐 두 번에 나눠 바꾼다."""
    pending = [(src, dest) for src, dest, *_ in moves if src.name != dest.name]
    temps = []
    for src, dest in pending:
        tmp = src.with_name(f".renaming_{uuid.uuid4().hex}{src.suffix}")
        src.rename(tmp)
        temps.append((tmp, dest))
    for tmp, dest in temps:
        tmp.rename(dest)


def main():
    parser = argparse.ArgumentParser(description="사진 이름을 촬영날짜_순번으로 변경")
    parser.add_argument("folder", nargs="?", default="사진")
    parser.add_argument("--apply", action="store_true", help="실제로 이름 변경")
    args = parser.parse_args()

    root = Path(args.folder).resolve()
    if not root.is_dir():
        sys.exit(f"폴더를 찾을 수 없습니다: {root}")

    moves = plan(root)
    if not moves:
        print("사진이 없습니다.")
        return

    mode = "변경" if args.apply else "미리보기 (실제로 바꾸지 않음)"
    print(f"[{mode}] {root}\n")
    width = max(display_width(src.name) for src, *_ in moves)
    for src, dest, dt, source in moves:
        pad = " " * (width - display_width(src.name))
        mark = "(그대로)" if src.name == dest.name else ""
        print(f"  {src.name}{pad}  ->  {dest.name:<16} {dt:%Y-%m-%d %H:%M} [{source}] {mark}")

    changed = sum(1 for src, dest, *_ in moves if src.name != dest.name)
    fallback = sum(1 for *_, s in moves if s != "EXIF")
    print(f"\n요약: 사진 {len(moves)}장 중 {changed}장 이름 변경", end="")
    print(f", 촬영날짜 없음(수정일 사용) {fallback}장" if fallback else "")

    if args.apply:
        apply(moves)
        print("완료했습니다.")
    else:
        print("실제로 바꾸려면:  python rename_photos.py --apply")


if __name__ == "__main__":
    main()
