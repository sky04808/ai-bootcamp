"""추가 실습 2: 공지 샘플에서 이미 본 글을 빼고 새 글만 골라 alert.md에 알린다.

사용법
  python new_alert.py           새 공지를 골라 alert.md 맨 위에 기록하고 seen_links.txt 갱신
  python new_alert.py --dry-run 고르기만 하고 파일은 바꾸지 않음

입력 (강의 배포 원본은 읽기만 하고 고치지 않는다)
  4일차_추가실습파일/공지샘플/notices_sample.xlsx (.csv도 가능)
  seen_links.txt  이미 본 글 링크, 한 줄에 하나. 없으면 공지샘플의 seen_links.docx(.txt)로 처음 만든다

정리 규칙
  - 같은 링크는 한 번만 (샘플 안의 중복 줄 제거)
  - 날짜는 YYYY-MM-DD로 통일 (엑셀 날짜 숫자, 2026.12.03, 2026/12/03 모두 처리)
  - 새 글이 0건이면 '새 공지 없음'

표준 라이브러리만 쓴다 (xlsx, docx는 zip 안의 XML을 직접 읽음).
"""

import argparse
import csv
import datetime as dt
import os
import re
import sys
import zipfile
from collections import Counter

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SAMPLE_DIR = os.path.join(BASE_DIR, "4일차_추가실습파일", "공지샘플")
SEEN_PATH = os.path.join(BASE_DIR, "seen_links.txt")
ALERT_PATH = os.path.join(BASE_DIR, "alert.md")
KST = dt.timezone(dt.timedelta(hours=9))
EXCEL_EPOCH = dt.date(1899, 12, 30)  # 엑셀 날짜 숫자 0의 기준일


# ---------------------------------------------------------------- 파일 읽기

def read_xlsx(path: str) -> list[dict]:
    """첫 번째 시트를 [{머리글: 값}] 목록으로 읽는다."""
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            xml = z.read("xl/sharedStrings.xml").decode("utf-8")
            for si in re.findall(r"<si>(.*?)</si>", xml, re.S):
                shared.append("".join(re.findall(r"<t[^>]*>([^<]*)</t>", si)))
        sheet = z.read("xl/worksheets/sheet1.xml").decode("utf-8")

    table = []
    for row in re.findall(r"<row[^>]*>(.*?)</row>", sheet, re.S):
        cells = {}
        for attrs, body in re.findall(r"<c\b([^>]*?)(?:/>|>(.*?)</c>)", row, re.S):
            ref = re.search(r'r="([A-Z]+)\d+"', attrs)
            kind = re.search(r't="(\w+)"', attrs)
            value = re.search(r"<v>([^<]*)</v>", body or "")
            inline = re.search(r"<t[^>]*>([^<]*)</t>", body or "")
            if inline:
                text = inline.group(1)
            elif value and kind and kind.group(1) == "s":
                text = shared[int(value.group(1))]
            else:
                text = value.group(1) if value else ""
            if ref:
                cells[ref.group(1)] = unescape_xml(text)
        table.append(cells)

    if not table:
        return []
    columns = sorted(table[0], key=lambda c: (len(c), c))
    header = [table[0][c].strip() for c in columns]
    return [{h: cells.get(c, "").strip() for h, c in zip(header, columns)} for cells in table[1:] if cells]


def read_csv(path: str) -> list[dict]:
    with open(path, newline="", encoding="utf-8-sig") as f:
        return [{k.strip(): (v or "").strip() for k, v in r.items()} for r in csv.DictReader(f)]


def read_docx_lines(path: str) -> list[str]:
    with zipfile.ZipFile(path) as z:
        xml = z.read("word/document.xml").decode("utf-8")
    lines = []
    for p in re.findall(r"<w:p[ >].*?</w:p>", xml, re.S):
        text = "".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", p)).strip()
        if text:
            lines.append(unescape_xml(text))
    return lines


def unescape_xml(text: str) -> str:
    return (text.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"')
            .replace("&apos;", "'").replace("&amp;", "&"))


def find_sample() -> str:
    for name in ("notices_sample.csv", "notices_sample.xlsx"):
        path = os.path.join(SAMPLE_DIR, name)
        if os.path.exists(path):
            return path
    sys.exit(f"공지 샘플을 찾지 못했습니다: {SAMPLE_DIR}")


def original_seen() -> list[str]:
    """공지샘플에 들어 있는 seen_links 원본(.txt 또는 .docx)을 읽는다."""
    txt = os.path.join(SAMPLE_DIR, "seen_links.txt")
    docx = os.path.join(SAMPLE_DIR, "seen_links.docx")
    if os.path.exists(txt):
        with open(txt, encoding="utf-8-sig") as f:
            return [line.strip() for line in f if line.strip()]
    if os.path.exists(docx):
        return read_docx_lines(docx)
    return []


def load_seen(create: bool = True) -> list[str]:
    """seen_links.txt를 읽는다. 없으면 원본으로 시작한다 (create=True면 파일도 만든다)."""
    if not os.path.exists(SEEN_PATH):
        links = original_seen()
        if create:
            save_seen(links)
            print(f"seen_links.txt를 처음 만들었습니다 (원본에서 링크 {len(links)}개).")
        return links
    with open(SEEN_PATH, encoding="utf-8-sig") as f:
        return [line.strip() for line in f if line.strip()]


def save_seen(links: list[str]) -> None:
    with open(SEEN_PATH, "w", encoding="utf-8") as f:
        f.write("".join(link + "\n" for link in links))


# ---------------------------------------------------------------- 정리

def to_date(value: str) -> dt.date:
    """엑셀 날짜 숫자(46357), 2026.12.03, 2026/12/03, 2026-12-03을 date로."""
    value = value.strip()
    if re.fullmatch(r"\d+(\.\d+)?", value):  # 소수 부분은 시각이므로 버린다
        return EXCEL_EPOCH + dt.timedelta(days=int(float(value)))
    m = re.fullmatch(r"(\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})\.?", value)
    if m:
        return dt.date(*map(int, m.groups()))
    raise ValueError(f"날짜 형식을 알 수 없습니다: {value!r}")


def clean_notices(rows: list[dict]) -> tuple[list[dict], int]:
    """링크 기준 중복 제거와 날짜 통일. (정리된 목록, 제거한 중복 수)"""
    seen_links, out, dup = set(), [], 0
    for r in rows:
        link = r.get("링크", "").strip()
        if not link:
            continue
        if link in seen_links:
            dup += 1
            continue
        seen_links.add(link)
        out.append({
            "번호": r.get("번호", "").removesuffix(".0"),
            "제목": r.get("제목", ""),
            "분류": r.get("분류", ""),
            "부서": r.get("작성부서", ""),
            "날짜": to_date(r.get("등록일", "")),
            "링크": link,
        })
    return out, dup


# ---------------------------------------------------------------- 알림

def alert_section(new: list[dict], now: dt.datetime, total: int, dup: int) -> str:
    head = f"## {now:%Y-%m-%d %H:%M} 실행"
    if not new:
        return f"{head}\n\n**새 공지 없음** (샘플 {total}건 모두 이미 본 글)\n"
    by_cat = Counter(n["분류"] for n in new)
    lines = [
        head, "",
        f"**새 공지 {len(new)}건** ({new[0]['날짜']} ~ {new[-1]['날짜']})",
        "",
        "분류별: " + ", ".join(f"{c} {k}건" for c, k in by_cat.most_common()),
        "",
        "| 날짜 | 분류 | 제목 | 부서 |",
        "|---|---|---|---|",
    ]
    cell = lambda t: t.replace("|", "\\|")  # 표 칸 구분 기호가 제목에 있으면 표가 깨지므로
    lines += [f"| {n['날짜']} | {cell(n['분류'])} | [{cell(n['제목'])}]({n['링크']}) | {cell(n['부서'])} |"
              for n in new]
    lines += ["", f"정리: 샘플 {total + dup}줄 중 같은 링크 중복 {dup}줄 제외, 날짜는 YYYY-MM-DD로 통일"]
    return "\n".join(lines) + "\n"


def write_alert(section: str) -> None:
    """최근 실행 결과를 맨 위에 쌓는다."""
    title = "# 새 공지 알림\n\n실습용 가상 공지(공지샘플)에서 이미 본 글을 뺀 새 글만 모았습니다. 최근 실행이 위에 있습니다.\n"
    old = ""
    if os.path.exists(ALERT_PATH):
        with open(ALERT_PATH, encoding="utf-8") as f:
            old = f.read().split("\n## ", 1)
            old = "## " + old[1] if len(old) > 1 else ""
    with open(ALERT_PATH, "w", encoding="utf-8") as f:
        f.write(title + "\n" + section + ("\n" + old if old else ""))


def main() -> None:
    parser = argparse.ArgumentParser(description="이미 본 글을 빼고 새 공지만 alert.md에 기록합니다.")
    parser.add_argument("--dry-run", action="store_true", help="파일을 바꾸지 않고 결과만 출력")
    args = parser.parse_args()

    sample = find_sample()
    rows = read_xlsx(sample) if sample.endswith(".xlsx") else read_csv(sample)
    notices, dup = clean_notices(rows)
    seen = load_seen(create=not args.dry_run)
    seen_set = set(seen)

    new = sorted((n for n in notices if n["링크"] not in seen_set),
                 key=lambda n: (n["날짜"], int(n["번호"]) if n["번호"].isdigit() else 0))
    now = dt.datetime.now(KST)

    print(f"샘플 {len(rows)}줄 -> 중복 {dup}줄 제외 {len(notices)}건, 이미 본 글 {len(seen_set)}개")
    print(f"새 공지 {len(new)}건" if new else "새 공지 없음")
    if args.dry_run:
        for n in new:
            print(f"  {n['날짜']} [{n['분류']}] {n['제목']}")
        return

    write_alert(alert_section(new, now, len(notices), dup))
    if new:
        save_seen(seen + [n["링크"] for n in new])
        print(f"alert.md 기록, seen_links.txt에 {len(new)}개 추가 (전체 {len(seen) + len(new)}줄)")
    else:
        print("alert.md 기록, seen_links.txt는 그대로")


if __name__ == "__main__":
    main()
