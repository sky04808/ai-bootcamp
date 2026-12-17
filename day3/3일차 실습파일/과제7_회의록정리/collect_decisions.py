"""회의록/*.docx 의 '결정 사항'을 모아 결정사항정리.xlsx 로 만든다.

실행: python collect_decisions.py
"""
import re
import sys
import zipfile
from datetime import date
from pathlib import Path
from xml.etree import ElementTree as ET

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

BASE = Path(__file__).resolve().parent
SRC_DIR = BASE / "회의록"
OUT = BASE / "결정사항정리.xlsx"

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
SECTION_TITLES = {"결정 사항", "결정사항"}          # 규칙 1
ROLES = ("총무", "회장", "부회장")                   # 규칙 3
NO_DECISION = re.compile(r"결정된\s*사항이\s*없")     # 규칙 4


# ---------- docx 읽기 ----------
def text_of(el):
    return "".join(t.text or "" for t in el.iter(W + "t")).strip()


def read_blocks(path):
    """본문을 순서대로 ('p', 스타일, 텍스트) / ('table', 행 리스트) 로 돌려준다."""
    root = ET.fromstring(zipfile.ZipFile(path).read("word/document.xml"))
    blocks = []
    for el in root.find(W + "body"):
        if el.tag == W + "p":
            st = el.find(f"{W}pPr/{W}pStyle")
            style = st.get(W + "val") if st is not None else ""
            txt = text_of(el)
            if txt:
                blocks.append(("p", style, txt))
        elif el.tag == W + "tbl":
            rows = [[text_of(tc) for tc in tr.findall(W + "tc")] for tr in el.iter(W + "tr")]
            blocks.append(("table", rows))
    return blocks


# ---------- 필드 정리 ----------
def split_person(raw):
    """'총무 이하은' -> ('이하은', '총무'). 없으면 빈칸."""
    raw = (raw or "").strip()
    for role in ROLES:
        if raw.startswith(role + " "):
            return raw[len(role):].strip(), role
    return raw, ""


def parse_deadline(raw, meeting):
    """'12/20까지', '3/06' -> date. 회의 월보다 앞선 월이면 다음 해 (규칙 6)."""
    m = re.search(r"(\d{1,2})\s*/\s*(\d{1,2})", raw or "")
    if not m:
        return None                                     # 규칙 7
    month, day = int(m.group(1)), int(m.group(2))
    year = meeting.year + (1 if month < meeting.month else 0)
    return date(year, month, day)


# 11-04 형식: 내용 (담당: 김서연, 기한: 11/10)
BULLET_RE = re.compile(r"^(?P<content>.*?)\s*\((?P<meta>[^()]*)\)\s*$")
# 12-02 형식: 1) 내용 / 담당 회장 윤서현 / 12/20까지
NUMBERED_RE = re.compile(r"^\s*\d+\)\s*")


def parse_meta(meta):
    person = re.search(r"담당\s*:\s*([^,]+)", meta)
    due = re.search(r"기한\s*:\s*([^,]+)", meta)
    return (person.group(1) if person else ""), (due.group(1) if due else "")


def parse_line(txt):
    """문장 한 줄 -> (내용, 담당 원문, 기한 원문)."""
    if NUMBERED_RE.match(txt):
        body = NUMBERED_RE.sub("", txt)
        # ' / ' (앞뒤 공백 있는 슬래시) 로만 나눠서 '12/20' 같은 날짜는 안 쪼갠다 (규칙 2)
        parts = [p.strip() for p in re.split(r"\s+/\s+", body)]
        content, person, due = parts[0], "", ""
        for p in parts[1:]:
            if p.startswith("담당"):
                person = re.sub(r"^담당\s*:?\s*", "", p)
            elif re.search(r"\d{1,2}/\d{1,2}", p):
                due = p
        return content, person, due
    m = BULLET_RE.match(txt)
    if m and ("담당" in m.group("meta") or "기한" in m.group("meta")):
        person, due = parse_meta(m.group("meta"))
        return m.group("content").strip(), person, due
    return txt.strip(), "", ""


# ---------- 회의록 한 개 처리 ----------
def parse_meeting(path):
    blocks = read_blocks(path)
    title = next((b[2] for b in blocks if b[0] == "p" and "회의록" in b[2]), "")
    kind = "임시" if "임시" in title else ("정기" if "정기" in title else "")   # 규칙 5

    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", path.stem)
    meeting = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))

    decisions, in_section, found_section = [], False, False
    for b in blocks:
        if b[0] == "p" and b[1].startswith("Heading"):
            in_section = b[2].strip() in SECTION_TITLES
            found_section |= in_section
            continue
        if not in_section:
            continue
        if b[0] == "table":
            header, *rows = b[1]
            idx = {h.strip(): i for i, h in enumerate(header)}
            for r in rows:
                get = lambda key: r[idx[key]].strip() if key in idx and idx[key] < len(r) else ""
                if get("결정 내용"):
                    decisions.append((get("결정 내용"), get("담당자"), get("기한")))
        else:
            txt = b[2]
            if NO_DECISION.search(txt):
                continue
            decisions.append(parse_line(txt))

    if not found_section:
        print(f"경고: {path.name} 에서 결정 사항 섹션을 찾지 못함", file=sys.stderr)

    rows = []
    for content, person_raw, due_raw in decisions:
        name, role = split_person(person_raw)
        rows.append({
            "회의 날짜": meeting,
            "회의 종류": kind,
            "결정 내용": content,
            "담당자": name,
            "직책": role,
            "기한": parse_deadline(due_raw, meeting),
            "출처(파일명)": path.name,
        })
    return meeting, kind, rows


# ---------- 엑셀 쓰기 ----------
HEAD_FONT = Font(bold=True, color="FFFFFF")
HEAD_FILL = PatternFill("solid", fgColor="4472C4")


def write_sheet(ws, headers, rows, widths, date_cols=()):
    ws.append(headers)
    for c in ws[1]:
        c.font, c.fill = HEAD_FONT, HEAD_FILL
        c.alignment = Alignment(horizontal="center")
    for r in rows:
        ws.append(r)
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for col in date_cols:
        for cell in ws[get_column_letter(col)][1:]:
            cell.number_format = "yyyy-mm-dd"
    ws.freeze_panes = "A2"


def main():
    files = sorted(SRC_DIR.glob("회의록_*.docx"))
    meetings, all_rows = [], []
    for f in files:
        meeting, kind, rows = parse_meeting(f)
        meetings.append((meeting, kind, f.name, len(rows)))
        all_rows.extend(rows)

    # 기한 빠른 순, 기한 없는 건 맨 아래 (같으면 회의 날짜 순)
    all_rows.sort(key=lambda r: (r["기한"] is None, r["기한"] or date.max, r["회의 날짜"]))

    cols = ["회의 날짜", "회의 종류", "결정 내용", "담당자", "직책", "기한", "출처(파일명)"]
    wb = Workbook()
    ws = wb.active
    ws.title = "결정사항"
    write_sheet(ws, cols, [[r[c] for c in cols] for r in all_rows],
                [12, 10, 48, 10, 8, 12, 26], date_cols=(1, 6))

    ws2 = wb.create_sheet("회의별 건수")
    write_sheet(ws2, ["회의 날짜", "회의 종류", "결정 건수", "출처(파일명)"],
                [[m, k, n, name] for m, k, name, n in meetings]
                + [["합계", "", f"=SUM(C2:C{len(meetings) + 1})", ""]],
                [12, 10, 10, 26], date_cols=(1,))
    ws2.cell(ws2.max_row, 1).font = Font(bold=True)
    ws2.cell(ws2.max_row, 3).font = Font(bold=True)

    wb.save(OUT)
    print(f"저장: {OUT.name}  (결정 {len(all_rows)}건, 회의 {len(meetings)}개)")


if __name__ == "__main__":
    main()
