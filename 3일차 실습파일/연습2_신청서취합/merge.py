"""신청서/ 폴더의 엑셀 파일들을 하나로 합쳐 참가자명단.xlsx 를 만드는 스크립트.

    python merge.py

규칙
- 열 이름 통일: 이름, 학번, 학과, 학년, 연락처 (비슷한 열 이름은 ALIASES 로 맞춤)
  그 밖의 열(예: 신청일)은 버리지 않고 뒤에 붙임
- 중복: 학번이 같으면 1명으로 보고 먼저 읽은 행만 남김
  학번이 없는 행은 이름과 연락처가 글자 그대로 같을 때만 중복으로 봄
- 아래 경우는 자동으로 합치지 않고 둘 다 명단에 남긴 뒤 확인필요 시트에 기록
  · 이름과 번호는 같은데 연락처 형식만 다름 (010-1234-5678 / 01012345678)
  · 이름은 같은데 연락처가 다름 (동명이인인지, 번호를 바꿨는지 확인)
- 제외목록 시트: 중복이나 빈 행으로 뺀 행을 이유와 함께 기록
- 확인필요 시트: 애매한 값(학년 '2학년'/'二'/빈칸, 학과 오타 의심 등)은
  자동으로 고치지 않고 원래 값 그대로 두고 목록만 남김
- 원본 파일은 읽기만 하고 수정하지 않음

시트: 명단 / 집계(학과별·학년별 인원) / 차트(막대 차트 2개) / 제외목록 / 확인필요

외부 라이브러리 없이 동작합니다 (xlsx 는 XML 파일을 묶은 zip 이라 직접 읽고 씁니다).
"""

import re
import sys
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
SRC_DIR = HERE / "신청서"
OUT_FILE = HERE / "참가자명단.xlsx"

STANDARD = ["이름", "학번", "학과", "학년", "연락처"]
ALIASES = {  # 공백을 뺀 열 이름 -> 표준 이름
    "이름": "이름", "성명": "이름", "성함": "이름", "신청자": "이름",
    "학번": "학번", "학생번호": "학번", "학생ID": "학번", "학생id": "학번",
    "학과": "학과", "전공": "학과", "소속학과": "학과", "학부": "학과",
    "학년": "학년",
    "연락처": "연락처", "전화번호": "연락처", "휴대폰": "연락처", "핸드폰": "연락처",
    "휴대전화": "연락처", "전화": "연락처", "휴대폰번호": "연락처",
}

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


# ── 엑셀 읽기 ──────────────────────────────────────────────────────
def col_index(ref: str) -> int:
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def read_first_sheet(path: Path):
    """첫 시트를 {엑셀 행 번호: [값, ...]} 로 돌려준다 (읽기 전용)."""
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(M + "si"):
                shared.append("".join(t.text or "" for t in si.iter(M + "t")))
        workbook = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        targets = {r.get("Id"): r.get("Target") for r in rels}
        first = workbook.find(M + "sheets")[0]
        target = targets[first.get(R + "id")].lstrip("/")
        sheet = ET.fromstring(z.read(target if target.startswith("xl/") else "xl/" + target))

    rows = {}
    for row in sheet.iter(M + "row"):
        values = {}
        for c in row.findall(M + "c"):
            kind, v = c.get("t"), c.find(M + "v")
            if kind == "inlineStr":
                val = "".join(t.text or "" for t in c.iter(M + "t"))
            elif v is None:
                continue
            elif kind == "s":
                val = shared[int(v.text)]
            else:
                val = v.text
                if re.fullmatch(r"-?\d+\.0", val):  # 숫자 2.0 -> "2"
                    val = val[:-2]
            values[col_index(c.get("r"))] = val
        width = max(values) + 1 if values else 0
        rows[int(row.get("r"))] = [values.get(i, "") for i in range(width)]
    return rows


# ── 읽어서 모으기 ──────────────────────────────────────────────────
def standard_name(header: str) -> str:
    key = re.sub(r"\s+", "", header)
    return ALIASES.get(key, header.strip())


def load_all(src_dir: Path):
    """반환: (데이터 행 목록, 빈 행 목록, 덧붙일 기타 열 이름 목록)"""
    records, blanks, extra_cols = [], [], []
    for path in sorted(src_dir.glob("*.xlsx")):
        if path.name.startswith("~$"):
            continue
        rows = read_first_sheet(path)
        # 제목 행이 위에 있을 수 있으므로 '이름' 계열 열이 있는 행을 머리글로 본다
        header_no = next((n for n in sorted(rows)
                          if any(standard_name(v) == "이름" for v in rows[n])), None)
        if header_no is None:
            sys.exit(f"{path.name}: 머리글(이름 열)을 찾을 수 없습니다")
        header = [standard_name(h) for h in rows[header_no]]
        for h in header:
            if h and h not in STANDARD and h not in extra_cols:
                extra_cols.append(h)

        last = max(rows)
        for row_no in range(header_no + 1, last + 1):   # 중간에 통째로 빠진 행도 빈 행으로 센다
            vals = rows.get(row_no, [])
            if not any(v.strip() for v in vals):
                blanks.append({"원본파일": path.name, "원본행": row_no})
                continue
            rec = {h: (vals[i] if i < len(vals) else "") for i, h in enumerate(header) if h}
            rec["원본파일"], rec["원본행"] = path.name, row_no
            records.append(rec)
    return records, blanks, extra_cols


# ── 애매한 값 찾기 (고치지 않음) ───────────────────────────────────
def edit_distance(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def find_issues(records, has_student_id):
    issues = []

    def add(rec, col, reason):
        issues.append([rec["원본파일"], rec["원본행"], rec.get("이름", ""), col,
                       rec.get(col, ""), reason])

    dept_count = Counter(rec.get("학과", "") for rec in records)
    for rec in records:
        name = rec.get("이름", "")
        if not name.strip():
            add(rec, "이름", "이름이 비어 있음")
        elif not re.fullmatch(r"[가-힣]{2,5}", name):
            add(rec, "이름", "한글 2~5자가 아님 (오타인지 확인)")

        if has_student_id:
            sid = rec.get("학번", "")
            if not sid.strip():
                add(rec, "학번", "학번이 비어 있음 (이름+연락처로 중복 판단)")
            elif not re.fullmatch(r"\d+", sid):
                add(rec, "학번", "숫자가 아닌 글자가 섞임")

        grade = rec.get("학년", "")
        if not grade.strip():
            add(rec, "학년", "학년이 비어 있음")
        elif grade not in ("1", "2", "3", "4"):
            add(rec, "학년", "1~4 숫자 형식이 아님 (예: '2학년', '二')")

        dept = rec.get("학과", "")
        if not dept.strip():
            add(rec, "학과", "학과가 비어 있음")
        elif dept != dept.strip():
            add(rec, "학과", "앞뒤에 공백이 있음")
        elif re.search(r"\s", dept):
            add(rec, "학과", f"중간에 공백이 있음 ('{re.sub(r'\s+', '', dept)}' 오타?)")
        else:
            # 드물게 나오는 값이 더 흔한 값과 한 글자만 다르면 오타 의심
            similar = [d for d, n in dept_count.items()
                       if d != dept and n > dept_count[dept] and d.strip() == d
                       and edit_distance(d, dept) == 1]
            if similar:
                add(rec, "학과", f"'{similar[0]}'와 한 글자 다름 (오타?)")

        phone = rec.get("연락처", "")
        digits = re.sub(r"\D", "", phone)
        if not phone.strip():
            add(rec, "연락처", "연락처가 비어 있음")
        elif not re.fullmatch(r"01[016789]\d{7,8}", digits):
            add(rec, "연락처", "휴대폰 번호 형식이 아님")
    return issues


# ── 중복 제거 ──────────────────────────────────────────────────────
def dup_key(rec):
    sid = re.sub(r"\s", "", rec.get("학번", ""))
    if sid:
        return ("학번", sid)
    return ("이름+연락처", rec.get("이름", "").strip(), rec.get("연락처", "").strip())


def dedupe(records):
    """먼저 읽은 행을 남긴다. 반환: (남긴 행, [(지운 행, 남긴 행, 기준)])"""
    kept, removed = {}, []
    for rec in records:
        key = dup_key(rec)
        if key in kept:
            removed.append((rec, kept[key], key[0]))
        else:
            kept[key] = rec
    return list(kept.values()), removed


def same_name_issues(kept):
    """합치지 않고 남긴 행 중 이름이 같은 것들을 확인필요 항목으로 만든다."""
    issues = []
    by_name = defaultdict(list)
    for rec in kept:
        if rec.get("이름", "").strip():
            by_name[rec["이름"].strip()].append(rec)
    for name, group in by_name.items():
        for rec in group:
            for other in group:
                if other is rec:
                    continue
                mine, theirs = rec.get("연락처", ""), other.get("연락처", "")
                where = f"{other['원본파일']} {other['원본행']}행"
                if re.sub(r"\D", "", mine) == re.sub(r"\D", "", theirs):
                    reason = f"같은 이름·같은 번호인데 형식만 다름 ({where}: '{theirs}') - 같은 사람이면 하나 삭제"
                else:
                    reason = f"이름이 같고 연락처가 다름 ({where}: '{theirs}') - 동명이인인지 확인"
                issues.append([rec["원본파일"], rec["원본행"], name, "연락처", mine, reason])
    return issues


# ── 집계 ───────────────────────────────────────────────────────────
def label(value: str, what: str) -> str:
    """집계표에 쓸 이름. 빈칸이나 공백이 섞인 값은 눈에 보이게 표시한다 (값 자체는 고치지 않음)."""
    if not value.strip():
        return f"({what} 빈칸, 확인필요)"
    if value != value.strip() or re.search(r"\s", value):
        return f"'{value}' (확인필요)"
    return value


def count_by_dept(kept):
    counts = Counter(rec.get("학과", "") for rec in kept)
    ordered = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))   # 많은 순
    return [(label(d, "학과"), n) for d, n in ordered]


def count_by_grade(kept):
    counts = Counter(rec.get("학년", "") for rec in kept)

    def order(g):  # 1~4학년 순서, 그 밖의 값, 빈칸은 맨 뒤
        if g in ("1", "2", "3", "4"):
            return (0, int(g), "")
        return (2, 0, "") if not g.strip() else (1, 0, g)
    out = []
    for g in sorted(counts, key=order):
        name = f"{g}학년" if g in ("1", "2", "3", "4") else label(g, "학년")
        if g.strip() and g not in ("1", "2", "3", "4") and not name.endswith("(확인필요)"):
            name = f"'{g}' (확인필요)"
        out.append((name, counts[g]))
    return out


# ── 엑셀 쓰기 ──────────────────────────────────────────────────────
HEADER_FILL = "1F3864"   # 머리글 배경: 남색
HEADER_FONT = "FFFFFF"   # 머리글 글자: 흰색
BAR_COLOR = "257DE0"     # 막대 색
FONT_NAME = "맑은 고딕"
NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS_PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships"
NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart"
NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'


def col_letter(i: int) -> str:
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def text_width(value) -> int:
    return sum(2 if unicodedata.east_asian_width(ch) in "WF" else 1 for ch in str(value))


def fit_widths(rows):
    """열마다 가장 긴 값에 맞춘 너비. 칸 하나짜리 안내 문장 행은 계산에서 뺀다."""
    rows = [r for r in rows if len(r) != 1] or rows
    widths = []
    for c in range(max((len(r) for r in rows), default=0)):
        sizes = [text_width(r[c]) * (1.15 if i == 0 else 1)
                 for i, r in enumerate(rows) if c < len(r) and r[c] not in (None, "")]
        widths.append(round(min(max(max(sizes, default=0) + 3, 6), 60), 1) if sizes else 3)
    return widths


def cell_value(val):
    """숫자로만 된 짧은 값(번호, 학년, 인원 등)은 숫자 셀로, 나머지는 원래 글자 그대로."""
    if isinstance(val, int):
        return val
    s = "" if val is None else str(val)
    return int(s) if re.fullmatch(r"[1-9]\d{0,3}", s) else s


def sheet_xml(rows, header_rows=(1,), bold_rows=(), freeze=True, drawing=False):
    out = [XML_HEAD, f'<worksheet xmlns="{NS_MAIN}" xmlns:r="{NS_REL}">']
    if freeze:
        out.append('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" '
                   'activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>')
    else:
        out.append('<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>')
    widths = fit_widths(rows)
    if widths:
        out.append("<cols>" + "".join(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>'
                                      for i, w in enumerate(widths, 1)) + "</cols>")
    out.append("<sheetData>")
    for r, row in enumerate(rows, 1):
        style = ' s="1"' if r in header_rows else (' s="2"' if r in bold_rows else "")
        cells = []
        for c, raw in enumerate(row):
            ref, val = f"{col_letter(c)}{r}", (raw if r in header_rows else cell_value(raw))
            if isinstance(val, int):
                cells.append(f'<c r="{ref}"{style}><v>{val}</v></c>')
            elif val != "":
                space = ' xml:space="preserve"' if val != val.strip() else ""
                cells.append(f'<c r="{ref}" t="inlineStr"{style}><is><t{space}>{escape(val)}</t></is></c>')
        height = ' ht="22" customHeight="1"' if r in header_rows else ""
        out.append(f'<row r="{r}"{height}>{"".join(cells)}</row>')
    out.append("</sheetData>")
    if drawing:
        out.append('<drawing r:id="rId1"/>')
    out.append("</worksheet>")
    return "".join(out)


def styles_xml():
    return (XML_HEAD + f'<styleSheet xmlns="{NS_MAIN}">'
            f'<fonts count="3"><font><sz val="11"/><name val="{FONT_NAME}"/></font>'
            f'<font><b/><sz val="11"/><color rgb="FF{HEADER_FONT}"/><name val="{FONT_NAME}"/></font>'
            f'<font><b/><sz val="11"/><name val="{FONT_NAME}"/></font></fonts>'
            '<fills count="3"><fill><patternFill patternType="none"/></fill>'
            '<fill><patternFill patternType="gray125"/></fill>'
            f'<fill><patternFill patternType="solid"><fgColor rgb="FF{HEADER_FILL}"/></patternFill></fill></fills>'
            '<borders count="2"><border/><border><top style="thin"><color rgb="FF7F7F7F"/></top></border></borders>'
            '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/>'
            '<xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1">'
            '<alignment horizontal="center" vertical="center"/></xf>'
            '<xf fontId="2" borderId="1" applyFont="1" applyBorder="1"/>'   # 합계 행
            '</cellXfs></styleSheet>')


def drawing_xml(anchors):
    """anchors: [(시작 열, 시작 행, 끝 열, 끝 행), ...] 0부터 센 칸 번호. 차트 하나당 하나."""
    parts = [XML_HEAD, '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" '
             f'xmlns:a="{NS_A}">']
    for k, (c1, r1, c2, r2) in enumerate(anchors, 1):
        parts.append(
            '<xdr:twoCellAnchor>'
            f'<xdr:from><xdr:col>{c1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>{r1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>'
            f'<xdr:to><xdr:col>{c2}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>{r2}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>'
            f'<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="{k + 1}" name="차트 {k}"/>'
            '<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>'
            '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>'
            f'<a:graphic><a:graphicData uri="{NS_C}">'
            f'<c:chart xmlns:c="{NS_C}" xmlns:r="{NS_REL}" r:id="rId{k}"/>'
            '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>')
    parts.append("</xdr:wsDr>")
    return "".join(parts)


def bar_chart_xml(chart):
    """막대 차트 하나. chart: sheet, cat_col, val_col, first_row, labels, values, title, horizontal
    가로 막대는 첫 데이터가 맨 위에 오도록 범주 축을 뒤집는다. 값은 막대 끝에 표시하고 값 축은 숨긴다."""
    n, first = len(chart["labels"]), chart["first_row"]
    last = first + n - 1
    ref = f"'{chart['sheet']}'"
    horizontal = chart["horizontal"]

    def text(size, color):
        return (f'<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="{size}">'
                f'<a:solidFill><a:srgbClr val="{color}"/></a:solidFill>'
                f'<a:latin typeface="{FONT_NAME}"/><a:ea typeface="{FONT_NAME}"/></a:defRPr></a:pPr>'
                '<a:endParaRPr lang="ko-KR"/></a:p></c:txPr>')
    cats = "".join(f'<c:pt idx="{i}"><c:v>{escape(l)}</c:v></c:pt>' for i, l in enumerate(chart["labels"]))
    vals = "".join(f'<c:pt idx="{i}"><c:v>{v}</c:v></c:pt>' for i, v in enumerate(chart["values"]))
    cc, vc = chart["cat_col"], chart["val_col"]
    return (XML_HEAD + f'<c:chartSpace xmlns:c="{NS_C}" xmlns:a="{NS_A}" xmlns:r="{NS_REL}">'
            '<c:roundedCorners val="0"/><c:chart>'
            '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1400" b="1"/></a:pPr>'
            '<a:r><a:rPr lang="ko-KR" sz="1400" b="1"><a:solidFill><a:srgbClr val="191919"/></a:solidFill>'
            f'<a:latin typeface="{FONT_NAME}"/><a:ea typeface="{FONT_NAME}"/></a:rPr>'
            f'<a:t>{escape(chart["title"])}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>'
            '<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>'
            f'<c:barChart><c:barDir val="{"bar" if horizontal else "col"}"/><c:grouping val="clustered"/>'
            '<c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/>'
            f'<c:tx><c:strRef><c:f>{ref}!${vc}${first - 1}</c:f></c:strRef></c:tx>'
            f'<c:spPr><a:solidFill><a:srgbClr val="{BAR_COLOR}"/></a:solidFill></c:spPr>'
            '<c:invertIfNegative val="0"/>'
            '<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>' + text(1000, "191919") +
            '<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/>'
            '<c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>'
            f'<c:cat><c:strRef><c:f>{ref}!${cc}${first}:${cc}${last}</c:f>'
            f'<c:strCache><c:ptCount val="{n}"/>{cats}</c:strCache></c:strRef></c:cat>'
            f'<c:val><c:numRef><c:f>{ref}!${vc}${first}:${vc}${last}</c:f><c:numCache>'
            f'<c:formatCode>General</c:formatCode><c:ptCount val="{n}"/>{vals}</c:numCache></c:numRef></c:val>'
            f'</c:ser><c:gapWidth val="{60 if horizontal else 80}"/><c:axId val="1001"/><c:axId val="1002"/></c:barChart>'
            f'<c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="{"maxMin" if horizontal else "minMax"}"/></c:scaling>'
            f'<c:delete val="0"/><c:axPos val="{"l" if horizontal else "b"}"/><c:numFmt formatCode="General" sourceLinked="0"/>'
            '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>'
            '<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="BFBFBF"/></a:solidFill></a:ln></c:spPr>'
            + text(1000, "333333") +
            '<c:crossAx val="1002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/>'
            '<c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>'
            '<c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling>'
            f'<c:delete val="1"/><c:axPos val="{"b" if horizontal else "l"}"/><c:numFmt formatCode="General" sourceLinked="1"/>'
            '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>'
            f'<c:crossAx val="1001"/><c:crosses val="{"max" if horizontal else "autoZero"}"/>'
            '<c:crossBetween val="between"/></c:valAx>'
            '<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>'
            '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>'
            '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>'
            '</c:chartSpace>')


def write_xlsx(path: Path, sheets):
    """sheets: [{"name", "rows", 선택: "header_rows", "bold_rows", "freeze", "charts", "anchors"}, ...]"""
    ct = [XML_HEAD, '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
          '<Default Extension="xml" ContentType="application/xml"/>'
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>']
    wb = [XML_HEAD, f'<workbook xmlns="{NS_MAIN}" xmlns:r="{NS_REL}"><sheets>']
    rels = [XML_HEAD, f'<Relationships xmlns="{NS_PKG_REL}">']
    files, chart_no, drawing_no = {}, 0, 0
    for i, sh in enumerate(sheets, 1):
        charts = sh.get("charts", [])
        ct.append(f'<Override PartName="/xl/worksheets/sheet{i}.xml" '
                  'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>')
        wb.append(f'<sheet name="{escape(sh["name"])}" sheetId="{i}" r:id="rId{i}"/>')
        rels.append(f'<Relationship Id="rId{i}" Type="{NS_REL}/worksheet" Target="worksheets/sheet{i}.xml"/>')
        files[f"xl/worksheets/sheet{i}.xml"] = sheet_xml(
            sh["rows"], sh.get("header_rows", (1,)), sh.get("bold_rows", ()),
            sh.get("freeze", True), drawing=bool(charts))
        if charts:
            drawing_no += 1
            d = drawing_no
            ct.append(f'<Override PartName="/xl/drawings/drawing{d}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>')
            files[f"xl/worksheets/_rels/sheet{i}.xml.rels"] = (
                XML_HEAD + f'<Relationships xmlns="{NS_PKG_REL}"><Relationship Id="rId1" '
                f'Type="{NS_REL}/drawing" Target="../drawings/drawing{d}.xml"/></Relationships>')
            files[f"xl/drawings/drawing{d}.xml"] = drawing_xml(sh["anchors"])
            drels = [XML_HEAD, f'<Relationships xmlns="{NS_PKG_REL}">']
            for k, chart in enumerate(charts, 1):
                chart_no += 1
                ct.append(f'<Override PartName="/xl/charts/chart{chart_no}.xml" '
                          'ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>')
                drels.append(f'<Relationship Id="rId{k}" Type="{NS_REL}/chart" Target="../charts/chart{chart_no}.xml"/>')
                files[f"xl/charts/chart{chart_no}.xml"] = bar_chart_xml(chart)
            files[f"xl/drawings/_rels/drawing{d}.xml.rels"] = "".join(drels) + "</Relationships>"
    rels.append(f'<Relationship Id="rId{len(sheets) + 1}" Type="{NS_REL}/styles" Target="styles.xml"/>')

    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", "".join(ct) + "</Types>")
        z.writestr("_rels/.rels", XML_HEAD + f'<Relationships xmlns="{NS_PKG_REL}">'
                   f'<Relationship Id="rId1" Type="{NS_REL}/officeDocument" Target="xl/workbook.xml"/>'
                   '</Relationships>')
        z.writestr("xl/workbook.xml", "".join(wb) + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels", "".join(rels) + "</Relationships>")
        z.writestr("xl/styles.xml", styles_xml())
        for name, data in files.items():
            z.writestr(name, data)


# ── 실행 ───────────────────────────────────────────────────────────
def main():
    import argparse
    parser = argparse.ArgumentParser(description="신청서 취합")
    parser.add_argument("--dry-run", action="store_true", help="파일을 만들지 않고 결과 숫자만 보여주기")
    dry_run = parser.parse_args().dry_run
    if not SRC_DIR.is_dir():
        sys.exit(f"폴더를 찾을 수 없습니다: {SRC_DIR}")

    records, blanks, extra_cols = load_all(SRC_DIR)
    has_student_id = any(rec.get("학번", "").strip() for rec in records)
    kept, removed = dedupe(records)
    issues = find_issues(records, has_student_id) + same_name_issues(kept)

    # 중복인데 다른 칸 값이 서로 다르면 확인필요에 추가
    for drop, keep, _ in removed:
        for col in STANDARD + extra_cols:
            a, b = drop.get(col, ""), keep.get(col, "")
            if col != "연락처" and a.strip() != b.strip():
                issues.append([drop["원본파일"], drop["원본행"], drop.get("이름", ""), col, a,
                               f"중복으로 뺐지만 남긴 행({keep['원본파일']} {keep['원본행']}행)은 '{b}'"])

    columns = STANDARD + extra_cols
    roster = [["번호"] + columns + ["원본파일"]]
    roster += [[i] + [rec.get(c, "") for c in columns] + [rec["원본파일"]]
               for i, rec in enumerate(kept, 1)]

    excluded = [["원본파일", "원본행", "이유"] + columns]
    for drop, keep, basis in removed:
        excluded.append([drop["원본파일"], drop["원본행"],
                         f"중복 ({basis} 같음) - 남긴 행: {keep['원본파일']} {keep['원본행']}행"]
                        + [drop.get(c, "") for c in columns])
    for b in blanks:
        excluded.append([b["원본파일"], b["원본행"], "빈 행"])

    issues.sort(key=lambda x: (x[0], x[1]))
    check = [["원본파일", "원본행", "이름", "열", "값", "확인할 내용"]] + issues

    # 집계: 왼쪽(A:B) 학과별, 오른쪽(D:E) 학년별. 맨 아래 합계.
    by_dept, by_grade = count_by_dept(kept), count_by_grade(kept)
    height = max(len(by_dept), len(by_grade))
    summary = [["학과", "인원", "", "학년", "인원"]]
    for i in range(height):
        left = list(by_dept[i]) if i < len(by_dept) else ["", ""]
        right = list(by_grade[i]) if i < len(by_grade) else ["", ""]
        summary.append(left + [""] + right)
    summary.append(["합계", len(kept), "", "합계", len(kept)])
    summary.append([])
    summary.append(["※ '(확인필요)' 항목은 원래 값을 고치지 않고 따로 센 것입니다. 확인필요 시트를 보세요."])

    def chart(cat_col, val_col, data, title, horizontal):
        return {"sheet": "집계", "cat_col": cat_col, "val_col": val_col, "first_row": 2,
                "labels": [d for d, _ in data], "values": [n for _, n in data],
                "title": title, "horizontal": horizontal}

    try:
        if dry_run:
            raise StopIteration
        write_xlsx(OUT_FILE, [
            {"name": "명단", "rows": roster},
            {"name": "집계", "rows": summary, "bold_rows": (height + 2,)},
            {"name": "차트", "rows": [], "freeze": False,
             "charts": [chart("A", "B", by_dept, f"학과별 인원 (총 {len(kept)}명)", True),
                        chart("D", "E", by_grade, f"학년별 인원 (총 {len(kept)}명)", False)],
             "anchors": [(1, 1, 11, 23), (1, 25, 11, 45)]},
            {"name": "제외목록", "rows": excluded},
            {"name": "확인필요", "rows": check},
        ])
    except StopIteration:
        pass
    except PermissionError:
        sys.exit(f"저장할 수 없습니다. {OUT_FILE.name} 이 엑셀에서 열려 있으면 닫고 다시 실행하세요.")

    files = len([p for p in SRC_DIR.glob("*.xlsx") if not p.name.startswith("~$")])
    if dry_run:
        print(f"[미리보기] {OUT_FILE.name} 을 만들지 않았습니다. 실행하면 아래 내용으로 저장합니다.\n")
    else:
        print(f"저장: {OUT_FILE}  (원본 {files}개 파일은 읽기만 함)\n")
    print(f"  원본 총 행 수   : {len(records) + len(blanks)}행 (신청 {len(records)}행 + 빈 행 {len(blanks)}행)")
    print(f"  중복 제외 수    : {len(removed)}행")
    print(f"  최종 인원       : {len(kept)}명")
    print(f"  확인필요        : {len(issues)}건 (고치지 않고 원래 값 그대로 둠)")
    print("  학과별          : " + ", ".join(f"{d} {n}" for d, n in by_dept))
    print("  학년별          : " + ", ".join(f"{g} {n}" for g, n in by_grade))
    if not has_student_id:
        print("\n  ※ 학번 열이 없어서 이름과 연락처가 글자 그대로 같을 때만 중복으로 봤습니다.")
    if extra_cols:
        print(f"  ※ 표준 열 외에 {', '.join(extra_cols)} 열은 뒤에 그대로 붙였습니다.")


if __name__ == "__main__":
    main()
