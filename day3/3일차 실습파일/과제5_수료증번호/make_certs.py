"""수료번호가 들어간 수료증을 만들고 발급대장.xlsx 를 관리하는 스크립트.

    python make_certs.py             # 전체
    python make_certs.py --limit 3   # 번호 순서로 앞에서 3명만 (확인용)
    python make_certs.py --roster 다른명단.xlsx   # 공통 명단 대신 다른 명단 (테스트용)

번호 규칙
- 형식: DCU-AI-2026-001
- 처음 발급: 이름 가나다순으로 001 부터 (이름이 같으면 연락처 숫자 순)
- 발급대장.xlsx 가 있으면 거기 있는 사람은 기존 번호·발급일·파일 이름을 그대로 쓰고,
  새로 추가된 사람만 마지막 번호 다음부터 가나다순으로 붙임
- 같은 사람 = 이름 + 연락처 숫자. 명단에 두 번 있으면 한 장만
- 빈 값이나 '미기재' 같은 값은 바로 뒤에 붙은 말까지 뺌 ('소속: 심리학과 {{학년}}학년' -> '소속: 심리학과')
- 발급대장에 있는데 명단에서 빠진 사람은 기록을 지우지 않고 그대로 둠 (문서는 만들지 않음)

발급대장.xlsx
- '발급대장' 시트: 수료번호, 이름, 학과, 발급일, 파일 이름
- '식별정보' 시트: 수료번호, 이름, 연락처(숫자) - 다음 실행 때 같은 사람을 찾는 데 씀

결과: output/수료증/  (템플릿과 명단은 읽기만 합니다)
외부 라이브러리 없이 동작합니다.
"""

import argparse
import html
import re
import sys
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
TEMPLATE = HERE / "수료증_번호_템플릿.docx"
ROSTER = HERE.parent / "공통" / "참가자명단.xlsx"
LEDGER = HERE / "발급대장.xlsx"
OUT_DIR = HERE / "output" / "수료증"

NUMBER_FORMAT = "DCU-AI-2026-{:03d}"
NUMBER_PATTERN = re.compile(r"^DCU-AI-2026-(\d+)$")
ISSUE_DATE = "2026년 12월 17일"
LEDGER_COLUMNS = ["수료번호", "이름", "학과", "발급일", "파일 이름"]
EMPTY_WORDS = {"미기재", "미입력", "없음", "모름", "-"}   # 빈 값과 똑같이 다룰 글자

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PLACEHOLDER = re.compile(r"\{\{\s*([^{}]+?)\s*\}\}")


# ── 엑셀 읽기 ──────────────────────────────────────────────────────
def read_sheet(path: Path, sheet_name=None):
    """시트를 [{머리글: 값}, ...] 로. 빈 칸은 "" . 시트가 없으면 None."""
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(M + "si"):
                shared.append("".join(t.text or "" for t in si.iter(M + "t")))
        sheets = ET.fromstring(z.read("xl/workbook.xml")).find(M + "sheets")
        targets = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
        if sheet_name is None:
            sheet = sheets[0]
        else:
            sheet = next((s for s in sheets if s.get("name") == sheet_name), None)
            if sheet is None:
                return None
        target = targets[sheet.get(R + "id")].lstrip("/")
        root = ET.fromstring(z.read(target if target.startswith("xl/") else "xl/" + target))

    rows = []
    for row in root.iter(M + "row"):
        values = {}
        for c in row.findall(M + "c"):
            col = re.match(r"[A-Z]+", c.get("r")).group()
            kind, v = c.get("t"), c.find(M + "v")
            if kind == "inlineStr":
                values[col] = "".join(t.text or "" for t in c.iter(M + "t"))
            elif v is not None:
                val = shared[int(v.text)] if kind == "s" else v.text
                values[col] = val[:-2] if re.fullmatch(r"-?\d+\.0", val) else val
        rows.append((int(row.get("r")), values))
    if not rows:
        return []
    header = {col: name.strip() for col, name in rows[0][1].items()}
    out = []
    for row_no, values in rows[1:]:
        rec = {name: values.get(col, "") for col, name in header.items()}
        if any(v.strip() for v in rec.values()):
            rec["_행"] = row_no
            out.append(rec)
    return out


def person_key(name: str, phone: str):
    return (name.strip(), re.sub(r"\D", "", phone or ""))


# ── 번호 정하기 ────────────────────────────────────────────────────
def load_ledger():
    """기존 발급대장. 반환: (대장 행 목록, {같은 사람 키: 대장 행})"""
    if not LEDGER.exists():
        return [], {}
    entries = read_sheet(LEDGER, "발급대장") or []
    ids = read_sheet(LEDGER, "식별정보")
    if ids is None:
        sys.exit("발급대장.xlsx 에 '식별정보' 시트가 없어 같은 사람을 찾을 수 없습니다.")
    phone_by_no = {r["수료번호"].strip(): r.get("연락처", "") for r in ids}
    by_key = {}
    for e in entries:
        no = e["수료번호"].strip()
        if not NUMBER_PATTERN.match(no):
            sys.exit(f"발급대장 {e['_행']}행의 수료번호 형식이 다릅니다: {no!r}")
        if no not in phone_by_no:
            sys.exit(f"발급대장의 {no} ({e['이름']}) 가 식별정보 시트에 없습니다.")
        by_key[person_key(e["이름"], phone_by_no[no])] = e
        e["_연락처"] = phone_by_no[no]
    return entries, by_key


def plan(people, ledger_entries, ledger_by_key):
    """반환: (발급 목록[번호순], 건너뛴 중복, 명단에서 빠진 대장 기록)"""
    unique, skipped, seen = [], [], {}
    for p in people:
        key = person_key(p["이름"], p.get("연락처", ""))
        if key in seen:
            skipped.append((p, seen[key]))
        else:
            seen[key] = p
            unique.append(p)

    issues, used_files = [], {e["파일 이름"].strip() for e in ledger_entries}
    last = max((int(NUMBER_PATTERN.match(e["수료번호"].strip()).group(1)) for e in ledger_entries), default=0)

    new_people = []
    for p in unique:
        old = ledger_by_key.get(person_key(p["이름"], p.get("연락처", "")))
        if old:
            issues.append({"person": p, "번호": old["수료번호"].strip(), "발급일": old["발급일"].strip(),
                           "파일": old["파일 이름"].strip(), "구분": "기존"})
        else:
            new_people.append(p)

    # 새로 추가된 사람: 가나다순 (이름이 같으면 연락처 숫자 순)
    new_people.sort(key=lambda p: person_key(p["이름"], p.get("연락처", "")))
    for p in new_people:
        last += 1
        name = re.sub(r'[\\/:*?"<>|\s]+', "", p["이름"]) or "이름없음"
        filename, n = f"수료증_{name}.docx", 1
        while filename in used_files:          # 동명이인: _2, _3 ...
            n += 1
            filename = f"수료증_{name}_{n}.docx"
        used_files.add(filename)
        issues.append({"person": p, "번호": NUMBER_FORMAT.format(last), "발급일": ISSUE_DATE,
                       "파일": filename, "구분": "신규"})

    issues.sort(key=lambda x: int(NUMBER_PATTERN.match(x["번호"]).group(1)))
    current = set(seen)
    dropped = [e for k, e in ledger_by_key.items() if k not in current]
    return issues, skipped, dropped


# ── 템플릿 채우기 (연습3 make_docs.py 와 같은 방식) ─────────────────
def fill_text(text: str, values: dict, missing: set) -> str:
    def drop_empty(m):  # 빈 값은 앞 공백과 바로 뒤에 붙은 말('학년' 등)까지 뺀다
        return "" if m.group(1) in values and not values[m.group(1)] else m.group(0)
    text = re.sub(r"\s*\{\{\s*([^{}]+?)\s*\}\}[가-힣]*", drop_empty, text)

    def repl(m):
        if m.group(1) not in values:
            missing.add(m.group(1))
            return m.group(0)
        return values[m.group(1)]
    return PLACEHOLDER.sub(repl, text)


def fill_part(xml: str, values: dict, missing: set) -> str:
    def per_paragraph(pm):
        para = pm.group(0)
        texts = list(re.finditer(r"<w:t(?:\s[^>]*)?>([^<]*)</w:t>", para))
        joined = "".join(html.unescape(t.group(1)) for t in texts)
        if "{{" not in joined:
            return para
        new = fill_text(joined, values, missing)
        out, last = [], 0
        for i, t in enumerate(texts):
            out.append(para[last:t.start()])
            out.append(f'<w:t xml:space="preserve">{html.escape(new, quote=False) if i == 0 else ""}</w:t>')
            last = t.end()
        out.append(para[last:])
        return "".join(out)
    return re.sub(r"<w:p[ >].*?</w:p>", per_paragraph, xml, flags=re.S)


def make_doc(out_path: Path, values: dict) -> set:
    missing = set()
    with zipfile.ZipFile(TEMPLATE) as src, zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename.startswith("word/") and item.filename.endswith(".xml") and b"{{" in data:
                data = fill_part(data.decode("utf-8"), values, missing).encode("utf-8")
            dst.writestr(item, data)
    return missing


# ── 발급대장 쓰기 ──────────────────────────────────────────────────
NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS_PKG = "http://schemas.openxmlformats.org/package/2006/relationships"
XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'


def col_letter(i: int) -> str:
    s, i = "", i + 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def sheet_xml(rows):
    width = lambda v: sum(2 if unicodedata.east_asian_width(ch) in "WF" else 1 for ch in str(v))
    widths = [max(width(r[c]) for r in rows if c < len(r)) + 3 for c in range(len(rows[0]))]
    out = [XML_HEAD, f'<worksheet xmlns="{NS_MAIN}">',
           '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" '
           'activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>']
    out += [f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths, 1)]
    out.append("</cols><sheetData>")
    for r, row in enumerate(rows, 1):
        style = ' s="1"' if r == 1 else ""
        cells = "".join(f'<c r="{col_letter(c)}{r}" t="inlineStr"{style}><is><t>{escape(str(v))}</t></is></c>'
                        for c, v in enumerate(row) if v != "")
        out.append(f'<row r="{r}">{cells}</row>')
    out.append("</sheetData></worksheet>")
    return "".join(out)


def write_ledger(path: Path, sheets):
    ct = [XML_HEAD, '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
          '<Default Extension="xml" ContentType="application/xml"/>'
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>']
    wb = [XML_HEAD, f'<workbook xmlns="{NS_MAIN}" xmlns:r="{NS_REL}"><sheets>']
    rels = [XML_HEAD, f'<Relationships xmlns="{NS_PKG}">']
    for i, (name, _) in enumerate(sheets, 1):
        ct.append(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>')
        wb.append(f'<sheet name="{name}" sheetId="{i}" r:id="rId{i}"/>')
        rels.append(f'<Relationship Id="rId{i}" Type="{NS_REL}/worksheet" Target="worksheets/sheet{i}.xml"/>')
    rels.append(f'<Relationship Id="rId{len(sheets) + 1}" Type="{NS_REL}/styles" Target="styles.xml"/>')
    styles = (XML_HEAD + f'<styleSheet xmlns="{NS_MAIN}">'
              '<fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font>'
              '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font></fonts>'
              '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
              '<fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/></patternFill></fill></fills>'
              '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
              '<cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1">'
              '<alignment horizontal="center"/></xf></cellXfs></styleSheet>')
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", "".join(ct) + "</Types>")
        z.writestr("_rels/.rels", XML_HEAD + f'<Relationships xmlns="{NS_PKG}"><Relationship Id="rId1" '
                   f'Type="{NS_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr("xl/workbook.xml", "".join(wb) + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels", "".join(rels) + "</Relationships>")
        z.writestr("xl/styles.xml", styles)
        for i, (_, rows) in enumerate(sheets, 1):
            z.writestr(f"xl/worksheets/sheet{i}.xml", sheet_xml(rows))


# ── 실행 ───────────────────────────────────────────────────────────
def main():
    parser = argparse.ArgumentParser(description="수료번호 수료증 + 발급대장")
    parser.add_argument("--limit", type=int, help="번호 순서로 앞에서 N명만 (확인용)")
    parser.add_argument("--roster", help=f"명단 파일 (기본: {ROSTER})")
    parser.add_argument("--dry-run", action="store_true", help="수료증·발급대장을 쓰지 않고 번호 계획만 보여주기")
    args = parser.parse_args()
    roster = Path(args.roster) if args.roster else ROSTER
    for path in (TEMPLATE, roster):
        if not path.exists():
            sys.exit(f"파일을 찾을 수 없습니다: {path}")

    people = [p for p in read_sheet(roster, "명단") or read_sheet(roster) if p.get("이름", "").strip()]
    ledger_entries, ledger_by_key = load_ledger()
    issues, skipped, dropped = plan(people, ledger_entries, ledger_by_key)

    # --limit: 이번에 실제로 만들 사람. 기존 대장에 있는 사람은 다시 만들어도 번호가 같다
    targets = issues[:args.limit] if args.limit else issues
    if args.dry_run:
        print("[미리보기] 수료증과 발급대장을 쓰지 않습니다. 실행하면 아래 번호로 만듭니다.\n")
    else:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"명단   : {roster.name} ({len(people)}행" + (f", 같은 사람 중복 {len(skipped)}행 제외" if skipped else "") + ")")
    print(f"발급대장: {'기존 ' + str(len(ledger_entries)) + '명' if ledger_entries else '없음 (처음 발급)'}")
    print(f"결과   : {OUT_DIR}\n")

    warnings = []
    for it in targets:
        p = it["person"]
        values = {k: ("" if v.strip() in EMPTY_WORDS else v.strip()) for k, v in p.items() if not k.startswith("_")}
        empty = sorted(k for k, v in p.items() if not k.startswith("_") and not values[k])
        values.update({"수료번호": it["번호"], "발급일": it["발급일"]})
        missing = set() if args.dry_run else make_doc(OUT_DIR / it["파일"], values)
        if missing:
            warnings.append(f"{it['파일']}: 채우지 못한 자리 {sorted(missing)}")
        if empty:
            warnings.append(f"{it['파일']}: 빈 값 {', '.join(f'{k}({p[k]!r})' for k in empty)} - 그 부분은 빼고 만듦")
        grade = values.get("학년", "")
        shown = values.get("학과", "") + (f" {grade}학년" if grade else "")
        print(f"  {it['번호']}  {it['파일']:<20} {values['이름']} / {shown}  [{it['구분']}]")

    # 발급대장: 기존 기록 + 이번에 만든 사람 (번호순). 명단에서 빠진 기존 기록도 남긴다
    made = {it["번호"]: it for it in targets}
    records = {e["수료번호"].strip(): (e["이름"].strip(), e["학과"].strip(), e["발급일"].strip(),
                                    e["파일 이름"].strip(), e["_연락처"]) for e in ledger_entries}
    for no, it in made.items():
        p = it["person"]
        records[no] = (p["이름"].strip(), p.get("학과", "").strip(), it["발급일"], it["파일"],
                       re.sub(r"\D", "", p.get("연락처", "")))
    ordered = sorted(records.items(), key=lambda kv: int(NUMBER_PATTERN.match(kv[0]).group(1)))
    try:
        if args.dry_run:
            raise StopIteration
        write_ledger(LEDGER, [
            ("발급대장", [LEDGER_COLUMNS] + [[no, n, d, date, f] for no, (n, d, date, f, _) in ordered]),
            ("식별정보", [["수료번호", "이름", "연락처"]] + [[no, n, ph] for no, (n, _, _, _, ph) in ordered]),
        ])
    except StopIteration:
        pass
    except PermissionError:
        sys.exit("발급대장.xlsx 가 엑셀에서 열려 있으면 닫고 다시 실행하세요.")

    new_count = sum(1 for it in targets if it["구분"] == "신규")
    print(f"\n{'만들 수료증' if args.dry_run else '만든 수료증'}: {len(targets)}장 (신규 번호 {new_count}개, 기존 번호 {len(targets) - new_count}개)"
          + (f"  - 전체 {len(issues)}명 중" if len(targets) < len(issues) else ""))
    print(f"발급대장  : {len(ordered)}명 {'이 될 예정' if args.dry_run else '기록'} ({LEDGER.name})")
    if skipped:
        print("같은 사람 중복으로 건너뜀: " + ", ".join(f"{p['이름']} ({p['_행']}행 = {k['_행']}행)" for p, k in skipped))
    if dropped:
        print("발급대장에는 있지만 명단에 없음 (기록 유지, 문서 안 만듦): "
              + ", ".join(f"{e['수료번호']} {e['이름']}" for e in dropped))
    for w in warnings:
        print("확인 필요:", w)


if __name__ == "__main__":
    main()
