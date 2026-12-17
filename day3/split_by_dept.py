"""참가자명단.xlsx를 학과별 파일(명단_학과이름.xlsx)로 나눈다.

원본은 읽기만 한다. 학과마다 원본을 새로 불러와 해당 학과가 아닌 행만 지우고
다른 이름으로 저장하므로, 머리글 서식·열 너비·빈칸이 그대로 남는다.

사용법:
    python split_by_dept.py          # 미리보기만 (파일 안 만듦)
    python split_by_dept.py --run    # 실제로 저장
"""
import sys
from collections import Counter
from pathlib import Path

import openpyxl

BASE = Path(__file__).resolve().parent
SRC = BASE / "3일차 실습파일" / "공통" / "참가자명단.xlsx"
OUT_DIR = BASE / "output" / "학과별"
DEPT_COL = 2  # B열 '학과'
HEADER_ROWS = 1


def dept_counts():
    wb = openpyxl.load_workbook(SRC, read_only=True)
    ws = wb.active
    counts = Counter(
        row[DEPT_COL - 1]
        for row in ws.iter_rows(min_row=HEADER_ROWS + 1, values_only=True)
        if any(v not in (None, "") for v in row)  # 완전히 빈 행은 제외
    )
    wb.close()
    return counts


def out_name(dept):
    name = "(학과미기재)" if dept in (None, "") else str(dept)
    for ch in '\\/:*?"<>|':
        name = name.replace(ch, "_")
    return f"명단_{name}.xlsx"


def write_dept(dept):
    wb = openpyxl.load_workbook(SRC)  # 원본은 메모리에만 올리고 저장하지 않음
    ws = wb.active
    # 아래에서부터 지워야 행 번호가 밀리지 않는다
    for r in range(ws.max_row, HEADER_ROWS, -1):
        if ws.cell(r, DEPT_COL).value != dept:
            ws.delete_rows(r)
    path = OUT_DIR / out_name(dept)
    wb.save(path)
    return path, ws.max_row - HEADER_ROWS


def main():
    run = "--run" in sys.argv
    counts = dept_counts()
    print(f"원본: {SRC}")
    print(f"저장 위치: {OUT_DIR}\n")
    for dept, n in sorted(counts.items(), key=lambda x: (-x[1], str(x[0]))):
        print(f"{dept} → {out_name(dept)}, {n}명")
    print(f"\n합계 {sum(counts.values())}명, 파일 {len(counts)}개")

    if not run:
        print("\n미리보기입니다. 실제로 저장하려면 --run 을 붙여 실행하세요.")
        return

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    print()
    for dept in counts:
        path, n = write_dept(dept)
        assert n == counts[dept], f"{dept}: 예상 {counts[dept]}명, 저장 {n}명"
        print(f"저장: {path.name} ({n}명)")


if __name__ == "__main__":
    main()
