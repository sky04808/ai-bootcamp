"""장학금_공고.pdf 의 '신청 자격' 표를 엑셀로 옮기는 스크립트 (pypdf 사용).

    python pdf_table.py
    python pdf_table.py --dry-run    # 저장하지 않고 옮길 표만 보여주기

- PDF에서 글자마다 위치(x, y)를 읽어 같은 높이(y)의 글자를 한 줄로 묶고,
  머리글 칸(장학금명 / 대상 / 성적 기준 / 지원 금액)이 시작하는 x 위치를 기준으로 칸을 나눔.
  ('성적우수 A', 'SW 인재' 처럼 공백이 들어간 값도 칸이 섞이지 않음)
- 표는 머리글 줄 다음부터 '유의 사항' 제목 앞까지.
- 값은 PDF에 적힌 글자 그대로 (예: '4.3 이상', '등록금 100%').
- 결과: output/장학금_신청자격.xlsx  (원본 PDF는 읽기만 함)
"""

import re
import sys
import unicodedata
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

from pypdf import PdfReader

HERE = Path(__file__).resolve().parent
SRC = HERE / "장학금_공고.pdf"
OUT = HERE / "output" / "장학금_신청자격.xlsx"
HEADERS = ["장학금명", "대상", "성적 기준", "지원 금액"]
END_MARK = "유의 사항"


def read_lines(page):
    """[(y, [(x, 글자), ...]), ...] 위에서 아래 순서."""
    glyphs = []

    def visit(text, cm, tm, font, size):
        if text and text != "\n":
            x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
            y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]
            glyphs.append((round(y, 1), x, text))
    page.extract_text(visitor_text=visit)
    lines = {}
    for y, x, t in glyphs:
        key = next((k for k in lines if abs(k - y) < 2), y)   # 높이가 거의 같으면 같은 줄
        lines.setdefault(key, []).append((x, t))
    return [(y, sorted(lines[y])) for y in sorted(lines, reverse=True)]


def joined(chars):
    return re.sub(r"\s+", " ", "".join(t for _, t in chars)).strip()


def column_starts(chars):
    """머리글 줄에서 각 머리글이 시작하는 x 위치."""
    text, pos = "", []
    for x, t in chars:
        for ch in t:
            text += ch
            pos.append(x)
    starts = []
    for h in HEADERS:
        m = re.search(r"\s*".join(map(re.escape, h.replace(" ", ""))), text)
        if not m:
            sys.exit(f"머리글 '{h}' 을 찾지 못했습니다.")
        starts.append(pos[m.start()])
    return starts


def extract_table():
    page = PdfReader(str(SRC)).pages[0]
    lines = read_lines(page)
    header_i = next((i for i, (_, c) in enumerate(lines)
                     if all(h.replace(" ", "") in joined(c).replace(" ", "") for h in HEADERS)), None)
    if header_i is None:
        sys.exit("머리글 줄을 찾지 못했습니다.")
    starts = column_starts(lines[header_i][1])
    rows = []
    for _, chars in lines[header_i + 1:]:
        if joined(chars).replace(" ", "") == END_MARK.replace(" ", ""):
            break
        cells = [[] for _ in HEADERS]
        for x, t in chars:
            k = max(i for i, s in enumerate(starts) if x >= s - 2) if x >= starts[0] - 2 else 0
            cells[k].append((x, t))
        rows.append([joined(c) for c in cells])
    return rows


def write_xlsx(path, rows):
    width = lambda v: sum(2 if unicodedata.east_asian_width(ch) in "WF" else 1 for ch in v)
    widths = [max(width(r[c]) for r in rows) + 3 for c in range(len(rows[0]))]
    sheet = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
             '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
             '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" '
             'activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>']
    sheet += [f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths, 1)]
    sheet.append("</cols><sheetData>")
    for r, row in enumerate(rows, 1):
        style = ' s="1"' if r == 1 else ""
        sheet.append(f'<row r="{r}">' + "".join(
            f'<c r="{chr(65 + c)}{r}" t="inlineStr"{style}><is><t>{escape(v)}</t></is></c>'
            for c, v in enumerate(row) if v) + "</row>")
    sheet.append("</sheetData></worksheet>")
    files = {
        "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
        "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="신청자격" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
        "xl/styles.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf></cellXfs></styleSheet>',
        "xl/worksheets/sheet1.xml": "".join(sheet),
    }
    path.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)


def main():
    import argparse
    parser = argparse.ArgumentParser(description="신청 자격 표를 엑셀로")
    parser.add_argument("--dry-run", action="store_true", help="저장하지 않고 표만 보여주기")
    rows = extract_table()
    if parser.parse_args().dry_run:
        print(f"[미리보기] {OUT.name} 에 저장하지 않았습니다. 실행하면 아래 {len(rows)}행을 옮깁니다.\n")
        print("  " + " | ".join(HEADERS))
        for r in rows:
            print("  " + " | ".join(r))
        return
    try:
        write_xlsx(OUT, [HEADERS] + rows)
    except PermissionError:
        sys.exit(f"{OUT.name} 이 엑셀에서 열려 있으면 닫고 다시 실행하세요.")
    print(f"저장: {OUT}  (머리글 1행 + 데이터 {len(rows)}행)\n")
    for r in rows:
        print("  " + " | ".join(r))


if __name__ == "__main__":
    main()
