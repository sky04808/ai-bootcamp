"""신청서/ 폴더의 엑셀 파일들을 하나로 합쳐 참가자명단.xlsx 를 만드는 스크립트.

    python merge.py                 # ./신청서 -> ./참가자명단.xlsx

규칙
- '전화번호' 열은 '연락처'로 통일
- 빈 행은 버림
- 이름과 연락처가 같으면 중복으로 보고 한 번만 남김
  (연락처는 숫자만 비교: 010-1234-5678 과 01012345678 은 같은 번호)
  (남기는 행은 신청일이 가장 이른 것, 같으면 먼저 읽은 파일)
- 지운 중복 행은 '중복제거' 시트에 기록
- '학과별인원' 시트에 학과별 인원 표와 가로 막대 차트

서식
- 머리글: 굵게, 남색 배경, 흰 글자 / 열 너비는 내용에 맞춤 / 첫 행 고정

정리
- 모든 값의 앞뒤 공백 제거, 학과 이름 안의 공백 제거 ('경영학 과' -> '경영학과')
- 연락처는 010-1234-5678 형식으로 통일

외부 라이브러리 없이 동작합니다 (xlsx 는 XML 파일을 묶은 zip 이라 직접 읽고 씁니다).
"""

import re
import sys
import unicodedata
import zipfile
from collections import Counter
import xml.etree.ElementTree as ET
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
SRC_DIR = HERE / "신청서"
OUT_FILE = HERE / "참가자명단.xlsx"

COLUMNS = ["이름", "학과", "학년", "연락처", "신청일"]
RENAME = {"전화번호": "연락처"}

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


# ── 엑셀 읽기 ──────────────────────────────────────────────────────
def col_index(ref: str) -> int:
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def read_first_sheet(path: Path):
    """첫 시트를 [(엑셀 행 번호, [값, ...]), ...] 로 돌려준다. 빈 행도 포함."""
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

    rows = []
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
            values[col_index(c.get("r"))] = val
        width = max(values) + 1 if values else 0
        rows.append((int(row.get("r")), [values.get(i, "") for i in range(width)]))
    return rows


# ── 정리 ───────────────────────────────────────────────────────────
def clean(column: str, value: str) -> str:
    value = (value or "").strip()
    if column == "학과":
        value = re.sub(r"\s+", "", value)
    if column == "연락처":
        digits = re.sub(r"\D", "", value)
        if len(digits) == 11:
            value = f"{digits[:3]}-{digits[3:7]}-{digits[7:]}"
    if column == "학년" and re.fullmatch(r"\d+(\.0)?", value):
        value = str(int(float(value)))
    return value


def load_all(src_dir: Path):
    """모든 파일의 데이터 행을 읽는다. 반환: (행 목록, 원본 행 수, 버린 빈 행 수)"""
    records, total, blank = [], 0, 0
    for path in sorted(src_dir.glob("*.xlsx")):
        if path.name.startswith("~$"):
            continue
        rows = read_first_sheet(path)
        # 제목 행이 위에 있을 수 있으므로 '이름' 이 들어 있는 행을 머리글로 본다
        header_at = next(i for i, (_, vals) in enumerate(rows) if "이름" in [v.strip() for v in vals])
        header = [RENAME.get(h.strip(), h.strip()) for h in rows[header_at][1]]
        missing = set(COLUMNS) - set(header)
        if missing:
            sys.exit(f"{path.name}: 열을 찾을 수 없습니다 {sorted(missing)}")

        for row_no, vals in rows[header_at + 1:]:
            if not any(v.strip() for v in vals):
                blank += 1
                continue
            total += 1
            rec = {col: clean(col, vals[header.index(col)] if header.index(col) < len(vals) else "")
                   for col in COLUMNS}
            rec["원본파일"], rec["원본행"] = path.name, row_no
            records.append(rec)
    return records, total, blank


def dedupe(records):
    """이름 + 연락처(숫자만)가 같으면 신청일이 가장 이른 행만 남긴다."""
    kept, removed = {}, []
    for rec in records:
        key = (rec["이름"], re.sub(r"\D", "", rec["연락처"]))
        first = kept.get(key)
        if first is None:
            kept[key] = rec
        elif rec["신청일"] < first["신청일"]:
            removed.append((first, rec))
            kept[key] = rec
        else:
            removed.append((rec, first))
    return list(kept.values()), removed


# ── 엑셀 쓰기 ──────────────────────────────────────────────────────
HEADER_FILL = "1F3864"   # 머리글 배경: 남색
HEADER_FONT = "FFFFFF"   # 머리글 글자: 흰색
BAR_COLOR = "257DE0"     # 막대 색
FONT_NAME = "맑은 고딕"

NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS_PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships"
XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'


def col_letter(i: int) -> str:
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def text_width(value) -> int:
    """엑셀 열 너비 단위로 본 글자 폭. 한글 등 전각 문자는 2칸."""
    return sum(2 if unicodedata.east_asian_width(ch) in "WF" else 1 for ch in str(value))


def fit_widths(rows):
    """열마다 가장 긴 값에 맞춘 너비 (머리글은 굵어서 조금 더 넓게)."""
    widths = []
    for c in range(max(len(r) for r in rows)):
        longest = max(text_width(r[c]) * (1.15 if i == 0 else 1)
                      for i, r in enumerate(rows) if c < len(r) and r[c] not in (None, ""))
        widths.append(round(max(longest + 3, 6), 1))
    return widths


def sheet_xml(rows, has_drawing=False):
    out = [XML_HEAD, f'<worksheet xmlns="{NS_MAIN}" xmlns:r="{NS_REL}">',
           # 첫 행 고정
           '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" '
           'activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>', "<cols>"]
    for i, w in enumerate(fit_widths(rows), 1):
        out.append(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>')
    out.append("</cols><sheetData>")
    for r, row in enumerate(rows, 1):
        style = ' s="1"' if r == 1 else ""
        cells = []
        for c, val in enumerate(row):
            ref = f"{col_letter(c)}{r}"
            if isinstance(val, int):
                cells.append(f'<c r="{ref}"{style}><v>{val}</v></c>')
            elif val not in (None, ""):
                cells.append(f'<c r="{ref}" t="inlineStr"{style}><is><t>{escape(str(val))}</t></is></c>')
        height = ' ht="22" customHeight="1"' if r == 1 else ""
        out.append(f'<row r="{r}"{height}>{"".join(cells)}</row>')
    out.append("</sheetData>")
    if has_drawing:
        out.append('<drawing r:id="rId1"/>')
    out.append("</worksheet>")
    return "".join(out)


def styles_xml():
    return (XML_HEAD + f'<styleSheet xmlns="{NS_MAIN}">'
            f'<fonts count="2"><font><sz val="11"/><name val="{FONT_NAME}"/></font>'
            f'<font><b/><sz val="11"/><color rgb="FF{HEADER_FONT}"/><name val="{FONT_NAME}"/></font></fonts>'
            '<fills count="3"><fill><patternFill patternType="none"/></fill>'
            '<fill><patternFill patternType="gray125"/></fill>'
            f'<fill><patternFill patternType="solid"><fgColor rgb="FF{HEADER_FILL}"/></patternFill></fill></fills>'
            '<borders count="1"><border/></borders>'
            '<cellStyleXfs count="1"><xf/></cellStyleXfs>'
            '<cellXfs count="2"><xf/>'
            '<xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1">'
            '<alignment horizontal="center" vertical="center"/></xf></cellXfs>'
            '</styleSheet>')


def drawing_xml():
    """차트를 놓을 자리: D2 ~ L(데이터 행 수에 맞춘 높이)."""
    return (XML_HEAD +
            '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" '
            'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
            '<xdr:twoCellAnchor>'
            '<xdr:from><xdr:col>3</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>'
            '<xdr:to><xdr:col>12</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>22</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>'
            '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="학과별 인원 차트"/>'
            '<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>'
            '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>'
            '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">'
            f'<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="{NS_REL}" r:id="rId1"/>'
            '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>')


def bar_chart_xml(sheet_name, labels, values, title):
    """가로 막대 차트. 첫 데이터 행이 맨 위에 오도록 범주 축을 뒤집는다."""
    n = len(labels)
    ref = f"'{sheet_name}'"
    text = lambda size, color, bold=0: (
        f'<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="{size}" b="{bold}">'
        f'<a:solidFill><a:srgbClr val="{color}"/></a:solidFill>'
        f'<a:latin typeface="{FONT_NAME}"/><a:ea typeface="{FONT_NAME}"/></a:defRPr></a:pPr>'
        '<a:endParaRPr lang="ko-KR"/></a:p></c:txPr>')
    cats = "".join(f'<c:pt idx="{i}"><c:v>{escape(l)}</c:v></c:pt>' for i, l in enumerate(labels))
    vals = "".join(f'<c:pt idx="{i}"><c:v>{v}</c:v></c:pt>' for i, v in enumerate(values))
    no_line = '<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>'
    return (XML_HEAD +
            '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" '
            f'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="{NS_REL}">'
            '<c:roundedCorners val="0"/><c:chart>'
            f'<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1400" b="1"/></a:pPr>'
            f'<a:r><a:rPr lang="ko-KR" sz="1400" b="1"><a:solidFill><a:srgbClr val="191919"/></a:solidFill>'
            f'<a:latin typeface="{FONT_NAME}"/><a:ea typeface="{FONT_NAME}"/></a:rPr>'
            f'<a:t>{escape(title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>'
            '<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>'
            '<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/>'
            '<c:ser><c:idx val="0"/><c:order val="0"/>'
            f'<c:tx><c:strRef><c:f>{ref}!$B$1</c:f></c:strRef></c:tx>'
            f'<c:spPr><a:solidFill><a:srgbClr val="{BAR_COLOR}"/></a:solidFill></c:spPr>'
            '<c:invertIfNegative val="0"/>'
            '<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>' + text(1000, "191919") +
            '<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/>'
            '<c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>'
            f'<c:cat><c:strRef><c:f>{ref}!$A$2:$A${n + 1}</c:f><c:strCache><c:ptCount val="{n}"/>{cats}</c:strCache></c:strRef></c:cat>'
            f'<c:val><c:numRef><c:f>{ref}!$B$2:$B${n + 1}</c:f><c:numCache><c:formatCode>General</c:formatCode>'
            f'<c:ptCount val="{n}"/>{vals}</c:numCache></c:numRef></c:val>'
            '</c:ser><c:gapWidth val="60"/><c:axId val="1001"/><c:axId val="1002"/></c:barChart>'
            # 범주 축(학과): 위에서부터 데이터 순서대로
            '<c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="maxMin"/></c:scaling>'
            '<c:delete val="0"/><c:axPos val="l"/><c:numFmt formatCode="General" sourceLinked="0"/>'
            '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>'
            '<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="BFBFBF"/></a:solidFill></a:ln></c:spPr>'
            + text(1000, "333333") +
            '<c:crossAx val="1002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/>'
            '<c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>'
            # 값 축: 막대 끝에 숫자가 있으므로 숨김
            '<c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling>'
            '<c:delete val="1"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="1"/>'
            '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>'
            '<c:crossAx val="1001"/><c:crosses val="max"/><c:crossBetween val="between"/></c:valAx>'
            f'{no_line}</c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>'
            '<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>'
            '</c:chartSpace>')


def write_xlsx(path: Path, sheets):
    """sheets: [(시트 이름, 행 목록, 차트 정보 또는 None), ...]
    차트 정보: {"title": ..., "labels": [...], "values": [...]} (데이터는 A, B열 2행부터)"""
    ct = [XML_HEAD, '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
          f'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
          '<Default Extension="xml" ContentType="application/xml"/>'
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>']
    wb = [XML_HEAD, f'<workbook xmlns="{NS_MAIN}" xmlns:r="{NS_REL}"><sheets>']
    rels = [XML_HEAD, f'<Relationships xmlns="{NS_PKG_REL}">']
    files = {}
    chart_no = 0
    for i, (name, rows, chart) in enumerate(sheets, 1):
        ct.append(f'<Override PartName="/xl/worksheets/sheet{i}.xml" '
                  'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>')
        wb.append(f'<sheet name="{escape(name)}" sheetId="{i}" r:id="rId{i}"/>')
        rels.append(f'<Relationship Id="rId{i}" Type="{NS_REL}/worksheet" Target="worksheets/sheet{i}.xml"/>')
        files[f"xl/worksheets/sheet{i}.xml"] = sheet_xml(rows, has_drawing=bool(chart))
        if chart:
            chart_no += 1
            k = chart_no
            ct.append(f'<Override PartName="/xl/drawings/drawing{k}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>')
            ct.append(f'<Override PartName="/xl/charts/chart{k}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>')
            files[f"xl/worksheets/_rels/sheet{i}.xml.rels"] = (
                XML_HEAD + f'<Relationships xmlns="{NS_PKG_REL}"><Relationship Id="rId1" '
                f'Type="{NS_REL}/drawing" Target="../drawings/drawing{k}.xml"/></Relationships>')
            files[f"xl/drawings/drawing{k}.xml"] = drawing_xml()
            files[f"xl/drawings/_rels/drawing{k}.xml.rels"] = (
                XML_HEAD + f'<Relationships xmlns="{NS_PKG_REL}"><Relationship Id="rId1" '
                f'Type="{NS_REL}/chart" Target="../charts/chart{k}.xml"/></Relationships>')
            files[f"xl/charts/chart{k}.xml"] = bar_chart_xml(name, chart["labels"], chart["values"], chart["title"])
    n = len(sheets) + 1
    rels.append(f'<Relationship Id="rId{n}" Type="{NS_REL}/styles" Target="styles.xml"/>')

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
    if not SRC_DIR.is_dir():
        sys.exit(f"폴더를 찾을 수 없습니다: {SRC_DIR}")

    records, total, blank = load_all(SRC_DIR)
    kept, removed = dedupe(records)

    def as_row(rec):
        grade = int(rec["학년"]) if rec["학년"].isdigit() else rec["학년"]
        return [rec["이름"], rec["학과"], grade, rec["연락처"], rec["신청일"], rec["원본파일"]]

    roster = [["번호"] + COLUMNS + ["원본파일"]]
    roster += [[i] + as_row(rec) for i, rec in enumerate(kept, 1)]

    dup_sheet = [COLUMNS + ["원본파일", "원본행", "남긴 행"]]
    for drop, keep in removed:
        dup_sheet.append(as_row(drop) + [drop["원본행"], f'{keep["원본파일"]} {keep["원본행"]}행'])

    # 학과별 인원: 많은 순 (같으면 가나다순)
    counts = Counter(rec["학과"] for rec in kept)
    by_dept = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    dept_sheet = [["학과", "인원"]] + [[d, c] for d, c in by_dept]

    write_xlsx(OUT_FILE, [
        ("참가자명단", roster, None),
        ("중복제거", dup_sheet, None),
        ("학과별인원", dept_sheet, {"title": f"학과별 참가 인원 (총 {len(kept)}명)",
                                   "labels": [d for d, _ in by_dept],
                                   "values": [c for _, c in by_dept]}),
    ])

    no_grade = [r for r in kept if not r["학년"]]
    print(f"저장: {OUT_FILE}\n")
    print(f"  파일 수       : {len(list(SRC_DIR.glob('*.xlsx')))}개")
    print(f"  원본 총 행 수 : {total}행" + (f" (빈 행 {blank}개는 따로 버림)" if blank else ""))
    print(f"  중복 수       : {len(removed)}행  -> '중복제거' 시트에 기록")
    print(f"  최종 인원     : {len(kept)}명")
    print("  학과별 인원   : " + ", ".join(f"{d} {c}" for d, c in by_dept))
    if no_grade:
        print(f"\n  참고: 학년이 비어 있는 사람 {len(no_grade)}명 - "
              + ", ".join(f'{r["이름"]}({r["원본파일"]})' for r in no_grade))


if __name__ == "__main__":
    main()
