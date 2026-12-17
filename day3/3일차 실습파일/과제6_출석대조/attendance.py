"""신청명단과 현장 출석부를 연락처(숫자만) 기준으로 대조한다.

이름은 동명이인(예: 김민준 2명)이 있어 키로 쓰지 않는다.
원본 두 파일은 읽기만 하고, 결과는 출석대조결과.xlsx에 저장한다.

사용법:
    python attendance.py --dry-run   # 미리보기 (집계·검증만, 파일 안 만듦)
    python attendance.py             # 실제로 저장
"""
import re
import sys
from datetime import datetime, time
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill

BASE = Path(__file__).resolve().parent
APPLY_FILE = BASE / "신청명단.xlsx"
ATTEND_FILE = BASE / "출석부_현장.xlsx"
OUT_FILE = BASE / "출석대조결과.xlsx"

HEADER_FILL = PatternFill("solid", fgColor="DDEBF7")
HIGHLIGHT_FILL = PatternFill("solid", fgColor="FFF2CC")


def phone_key(value):
    """연락처에서 숫자만 남긴다. 010-1234-5678과 01012345678을 같게 본다."""
    return re.sub(r"\D", "", str(value or ""))


def to_time(value):
    """'9:56' 같은 텍스트를 시간 값으로 바꾼다."""
    if isinstance(value, time):
        return value
    if isinstance(value, datetime):
        return value.time()
    return datetime.strptime(str(value).strip(), "%H:%M").time()


def read_rows(path):
    ws = load_workbook(path, read_only=True, data_only=True).worksheets[0]
    rows = ws.iter_rows(values_only=True)
    header = [str(h).strip() for h in next(rows)]
    result = []
    for row in rows:
        if row is None or all(v is None for v in row):
            continue
        record = dict(zip(header, row))
        record["이름"] = str(record["이름"]).strip()
        result.append(record)
    return result


def index_by_phone(rows, label):
    index = {}
    for r in rows:
        key = phone_key(r["연락처"])
        if key in index:
            raise ValueError(f"{label}에 같은 연락처가 두 번 있습니다: {r['연락처']}")
        index[key] = r
    return index


def write_sheet(wb, title, header, rows, time_col=None, highlight=None):
    ws = wb.create_sheet(title)
    ws.append(header)
    for cell in ws[1]:
        cell.font = Font(bold=True)
        cell.fill = HEADER_FILL
    for row in rows:
        ws.append(row)
        if highlight and highlight(row):
            for cell in ws[ws.max_row]:
                cell.fill = HIGHLIGHT_FILL
    if time_col is not None:
        col = header.index(time_col) + 1
        for r in range(2, ws.max_row + 1):
            ws.cell(r, col).number_format = "h:mm"
    widths = {"이름": 14, "학과": 24, "학년": 8, "연락처": 16, "도착시간": 10,
              "신청명단 이름": 14, "출석부 이름": 14, "비고": 30}
    for i, h in enumerate(header, start=1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = widths.get(h, 12)
    ws.freeze_panes = "A2"
    return ws


def main():
    dry_run = "--dry-run" in sys.argv
    applicants = read_rows(APPLY_FILE)
    attendees = read_rows(ATTEND_FILE)
    apply_idx = index_by_phone(applicants, "신청명단")
    attend_idx = index_by_phone(attendees, "출석부")

    # 동명이인: 결석 시트에서 학과로 구분되도록 표시한다
    name_count = {}
    for r in applicants:
        name_count[r["이름"]] = name_count.get(r["이름"], 0) + 1
    same_names = {n for n, c in name_count.items() if c > 1}

    present, absent, walk_in, check = [], [], [], []

    for r in applicants:
        key = phone_key(r["연락처"])
        a = attend_idx.get(key)
        if a is None:
            absent.append(r)
        elif a["이름"] != r["이름"]:
            check.append((r, a))
        else:
            present.append((r, a))

    for a in attendees:
        if phone_key(a["연락처"]) not in apply_idx:
            walk_in.append(a)

    present.sort(key=lambda p: to_time(p[1]["도착시간"]))
    walk_in.sort(key=lambda a: to_time(a["도착시간"]))

    wb = Workbook()
    wb.remove(wb.active)

    write_sheet(
        wb, "출석",
        ["이름", "학과", "학년", "연락처", "도착시간"],
        [[r["이름"], r["학과"], r["학년"], r["연락처"], to_time(a["도착시간"])]
         for r, a in present],
        time_col="도착시간",
    )
    write_sheet(
        wb, "결석",
        ["이름", "학과", "학년", "연락처", "비고"],
        [[r["이름"], r["학과"], r["학년"], r["연락처"],
          f"동명이인 - {r['학과']} {r['이름']}" if r["이름"] in same_names else ""]
         for r in absent],
        highlight=lambda row: row[0] in same_names,
    )
    write_sheet(
        wb, "현장 등록",
        ["이름", "연락처", "도착시간"],
        [[a["이름"], a["연락처"], to_time(a["도착시간"])] for a in walk_in],
        time_col="도착시간",
    )
    if check:
        write_sheet(
            wb, "확인필요",
            ["연락처", "신청명단 이름", "출석부 이름", "학과", "도착시간"],
            [[r["연락처"], r["이름"], a["이름"], r["학과"], to_time(a["도착시간"])]
             for r, a in check],
            time_col="도착시간",
        )

    if not dry_run:
        wb.save(OUT_FILE)

    n_apply, n_attend = len(applicants), len(attendees)
    print(f"신청 {n_apply}명 / 출석부 {n_attend}명")
    print(f"출석 {len(present)} · 결석 {len(absent)} · 현장 등록 {len(walk_in)} · 확인필요 {len(check)}")
    ok1 = len(present) + len(check) + len(absent) == n_apply
    ok2 = len(present) + len(check) + len(walk_in) == n_attend
    print(f"검증1 출석+확인필요+결석 = {len(present) + len(check) + len(absent)} (신청 {n_apply}) {'OK' if ok1 else 'FAIL'}")
    print(f"검증2 출석+확인필요+현장 등록 = {len(present) + len(check) + len(walk_in)} (출석부 {n_attend}) {'OK' if ok2 else 'FAIL'}")
    if dry_run:
        print(f"미리보기입니다. {OUT_FILE.name} 은 만들지 않았습니다. 저장하려면 --dry-run 없이 실행하세요.")
    else:
        print(f"저장: {OUT_FILE.name}")
    if not (ok1 and ok2):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
