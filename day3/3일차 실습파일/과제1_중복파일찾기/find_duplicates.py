"""내자료/ 안에서 이름이 달라도 내용이 같은 파일을 찾아 중복목록.csv 로 저장한다.

실행: python find_duplicates.py
- 파일 내용(SHA-256)으로 비교한다. 이름은 보지 않는다.
- 파일을 지우거나 옮기지 않는다. 남길 파일은 사람이 고른다.
"""
import csv
import hashlib
from pathlib import Path

BASE = Path(__file__).resolve().parent
SRC = BASE / "내자료"
OUT = BASE / "중복목록.csv"

# 사람이 고른, 묶음마다 남길 파일 (BASE 기준 경로). 나머지는 '삭제 후보'로 표시만 한다.
KEEP = {
    "내자료/사진/MT_단체사진.jpg",
    "내자료/과제/리포트_최종.docx",
    "내자료/회비정리.xlsx",
}


def file_hash(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    files = sorted(p for p in SRC.rglob("*") if p.is_file())

    groups = {}
    for p in files:
        groups.setdefault(file_hash(p), []).append(p)
    dup_groups = [g for g in groups.values() if len(g) > 1]
    dup_groups.sort(key=lambda g: str(g[0].relative_to(BASE)))

    rows, undecided = [], []
    for no, group in enumerate(dup_groups, 1):
        paths = [p.relative_to(BASE).as_posix() for p in group]
        kept = [x for x in paths if x in KEEP]
        if len(kept) != 1:
            undecided.append(no)          # 아직 안 골랐거나 둘 이상 고른 묶음: 처리 칸 비움
        for p, rel in zip(group, paths):
            action = "" if len(kept) != 1 else ("남김" if rel in KEEP else "삭제 후보")
            rows.append([no, rel, p.stat().st_size, action])

    # 엑셀에서 한글이 깨지지 않게 utf-8-sig
    with OUT.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["묶음 번호", "파일 경로", "파일 크기(바이트)", "처리"])
        w.writerows(rows)

    single = len(files) - len(rows)
    print(f"전체 파일 {len(files)}개 = 중복 묶음 {len(dup_groups)}개에 든 파일 {len(rows)}개 + 혼자인 파일 {single}개")
    keep_n = sum(r[3] == "남김" for r in rows)
    del_n = sum(r[3] == "삭제 후보" for r in rows)
    print(f"남김 {keep_n}개, 삭제 후보 {del_n}개 (실제로 지우지 않음)")
    if undecided:
        print(f"남길 파일을 하나로 정하지 않은 묶음: {undecided}")
    print(f"저장: {OUT.name}")


if __name__ == "__main__":
    main()
