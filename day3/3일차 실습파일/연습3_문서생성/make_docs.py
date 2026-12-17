"""문서 템플릿(.docx)과 참가자 명단(.xlsx)으로 사람마다 문서를 만드는 스크립트.

    python make_docs.py              # 전체 (기본 템플릿: 수료증)
    python make_docs.py --template 참가확인서_템플릿.docx --limit 3   # 다른 템플릿
    python make_docs.py --limit 3    # 앞에서 3명만 (확인용)
    python make_docs.py --only 김민준 이유나   # 이 이름인 사람만 (동명이인은 모두)

- 템플릿의 {{이름}} 같은 자리를 명단의 같은 이름 열 값으로 채웁니다.
  명단에 없는 자리(과정명, 발급일)는 아래 FIXED 값으로 채웁니다.
- 값이 빈 자리는 바로 뒤에 붙은 말까지 통째로 뺍니다.
  예) 학년이 비면 '소속: 심리학과 {{학년}}학년' -> '소속: 심리학과'
- 같은 사람 중복(이름과 연락처 숫자가 같음)은 한 장만 만듭니다.
- 문서 종류는 템플릿 이름에서 '_템플릿' 을 뺀 부분 (수료증_템플릿.docx -> 수료증)
- 파일 이름: 종류_이름.docx / 동명이인은 두 번째부터 종류_이름_2.docx, _3 ...
- 결과: output/종류/  (템플릿과 명단 파일은 읽기만 합니다)

외부 라이브러리 없이 동작합니다 (docx, xlsx 는 XML 파일을 묶은 zip 이라 직접 읽고 씁니다).
"""

import argparse
import html
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
TEMPLATE_DIR = HERE / "templates"
DEFAULT_TEMPLATE = "수료증_템플릿.docx"
ROSTER = HERE.parent / "연습2_신청서취합" / "참가자명단.xlsx"
ROSTER_SHEET = "명단"            # 없으면 첫 번째 시트
OUT_ROOT = HERE / "output"

FIXED = {                         # 명단에 없는 자리에 넣을 값
    "과정명": "AI 부트캠프 과정",
    "발급일": "2026년 12월 17일",
    "행사명": "AI 부트캠프",
}

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PLACEHOLDER = re.compile(r"\{\{\s*([^{}]+?)\s*\}\}")


# ── 명단 읽기 ──────────────────────────────────────────────────────
def read_roster(path: Path, sheet_name: str):
    """머리글 행을 열 이름으로 써서 [{열 이름: 값}, ...] 로 돌려준다."""
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(M + "si"):
                shared.append("".join(t.text or "" for t in si.iter(M + "t")))
        sheets = ET.fromstring(z.read("xl/workbook.xml")).find(M + "sheets")
        targets = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
        sheet = next((s for s in sheets if s.get("name") == sheet_name), sheets[0])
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
        rows.append(values)
    header = {col: name.strip() for col, name in rows[0].items()}
    people = []
    for row_no, values in enumerate(rows[1:], 2):
        person = {name: values.get(col, "") for col, name in header.items()}   # 빈 칸도 "" 로
        person["_행"] = row_no
        if person.get("이름", "").strip():
            people.append(person)
    return people


# ── 템플릿 채우기 ──────────────────────────────────────────────────
def has_batchim(word: str) -> bool:
    ch = word.strip()[-1:] if word.strip() else ""
    return "가" <= ch <= "힣" and (ord(ch) - 0xAC00) % 28 != 0


def fill_text(text: str, values: dict, missing: set) -> str:
    # 값이 빈 자리는 앞 공백과 바로 뒤에 붙은 말('학년' 등)까지 함께 뺀다
    def drop_empty(m):
        return "" if m.group(1) in values and not values[m.group(1)] else m.group(0)
    text = re.sub(r"\s*\{\{\s*([^{}]+?)\s*\}\}[가-힣]*", drop_empty, text)
    def repl(m):
        key = m.group(1)
        if key not in values:
            missing.add(key)
            return m.group(0)          # 값이 없으면 자리 그대로 둬서 눈에 띄게
        return values[key]
    # '{{과정명}}을' 처럼 바로 뒤에 조사가 붙으면 받침에 맞춰 을/를, 이/가, 은/는 고르기
    def particle(m):
        key, josa = m.group(1), m.group(2)
        if key not in values:
            return m.group(0)
        pairs = {"을": "를", "를": "을", "이": "가", "가": "이", "은": "는", "는": "은"}
        batchim_form = josa if josa in "을이은" else pairs[josa]
        plain_form = pairs[batchim_form]
        return "{{" + key + "}}" + (batchim_form if has_batchim(values[key]) else plain_form)
    text = re.sub(r"\{\{\s*([^{}]+?)\s*\}\}([을를이가은는])(?![가-힣])", particle, text)
    return PLACEHOLDER.sub(repl, text)


def fill_part(xml: str, values: dict, missing: set) -> str:
    """문단(w:p)마다 글자를 이어 붙여 자리를 채운다.
    Word 가 {{이름}} 을 여러 조각(run)으로 나눠 저장해도 채워지도록, 바뀐 문단은
    첫 조각에 전체 글자를 넣고 나머지 조각은 비운다 (첫 조각의 글꼴·크기를 따름)."""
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
            body = html.escape(new, quote=False) if i == 0 else ""
            out.append(f'<w:t xml:space="preserve">{body}</w:t>')
            last = t.end()
        out.append(para[last:])
        return "".join(out)
    return re.sub(r"<w:p[ >].*?</w:p>", per_paragraph, xml, flags=re.S)


def make_doc(template: Path, out_path: Path, values: dict) -> set:
    missing = set()
    with zipfile.ZipFile(template) as src, zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename.startswith("word/") and item.filename.endswith(".xml") and b"{{" in data:
                data = fill_part(data.decode("utf-8"), values, missing).encode("utf-8")
            dst.writestr(item, data)
    return missing


def safe_filename(name: str) -> str:
    return re.sub(r'[\\/:*?"<>|\s]+', "", name) or "이름없음"


# ── 실행 ───────────────────────────────────────────────────────────
def main():
    parser = argparse.ArgumentParser(description="사람마다 문서 만들기")
    parser.add_argument("--template", default=DEFAULT_TEMPLATE,
                        help=f"템플릿 파일 (이름만 쓰면 templates/ 에서 찾음, 기본: {DEFAULT_TEMPLATE})")
    parser.add_argument("--limit", type=int, help="앞에서 N명만 만들기 (확인용)")
    parser.add_argument("--only", nargs="+", metavar="이름", help="이 이름인 사람만 만들기")
    parser.add_argument("--dry-run", action="store_true", help="파일을 만들지 않고 만들 목록만 보여주기")
    args = parser.parse_args()

    TEMPLATE = Path(args.template)
    if not TEMPLATE.exists():
        TEMPLATE = TEMPLATE_DIR / args.template
    doc_type = re.sub(r"_?템플릿$", "", TEMPLATE.stem) or TEMPLATE.stem
    OUT_DIR = OUT_ROOT / doc_type

    for path in (TEMPLATE, ROSTER):
        if not path.exists():
            sys.exit(f"파일을 찾을 수 없습니다: {path}")

    people = read_roster(ROSTER, ROSTER_SHEET)
    template_keys = set()
    with zipfile.ZipFile(TEMPLATE) as z:
        for n in z.namelist():
            if n.startswith("word/") and n.endswith(".xml"):
                plain = re.sub(r"<[^>]+>", "", z.read(n).decode("utf-8", "ignore"))
                template_keys |= {k.strip() for k in PLACEHOLDER.findall(plain)}

    # 파일 이름: 전체 명단 기준으로 동명이인 순번을 정해서, --limit 로 일부만 만들어도 이름이 같게
    # 같은 사람(이름 + 연락처 숫자 같음)이 또 나오면 한 장만
    same_person, unique, skipped = {}, [], []
    for person in people:
        key = (person["이름"].strip(), re.sub(r"\D", "", person.get("연락처", "")))
        if key[1] and key in same_person:
            skipped.append((person, same_person[key]))
        else:
            same_person[key] = person
            unique.append(person)

    seen, plans = Counter(), []
    for person in unique:
        name = person["이름"].strip()
        seen[name] += 1
        suffix = "" if seen[name] == 1 else f"_{seen[name]}"
        plans.append((person, f"{doc_type}_{safe_filename(name)}{suffix}.docx"))
    duplicates = {n: c for n, c in seen.items() if c > 1}

    targets = plans
    if args.only:
        wanted = {n.strip() for n in args.only}
        targets = [(p, f) for p, f in plans if p["이름"].strip() in wanted]
        unknown = wanted - {p["이름"].strip() for p, _ in targets}
        if unknown:
            sys.exit(f"명단에 없는 이름: {', '.join(sorted(unknown))}")
    if args.limit:
        targets = targets[:args.limit]
    if args.dry_run:
        print("[미리보기] 파일을 만들지 않습니다. 실행하면 아래 파일을 만듭니다.\n")
    else:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"템플릿 : {TEMPLATE.name}  (자리: {', '.join(sorted(template_keys))})")
    print(f"명단   : {ROSTER.name}  ({len(people)}행"
          + (f", 같은 사람 중복 {len(skipped)}행 빼고 {len(unique)}명)" if skipped else ")"))
    print(f"결과   : {OUT_DIR}\n")

    warnings = []
    for person, filename in targets:
        values = {k: v.strip() for k, v in person.items() if not k.startswith("_")}   # 앞뒤 공백만 정리
        values.update(FIXED)
        empty = sorted(k for k in template_keys if k in values and not values[k])
        missing = set() if args.dry_run else make_doc(TEMPLATE, OUT_DIR / filename, values)
        note = []
        if empty:
            note.append(f"빈 값: {', '.join(empty)} (그 부분은 빼고 만듦)")
        if missing:
            note.append(f"명단에 없는 자리: {', '.join(sorted(missing))}")
        if note:
            warnings.append((filename, note))
        grade = values.get("학년", "")
        shown = values.get("학과", "") + (f" {grade}학년" if grade else "")
        print(f"  {filename:<22} {person['이름'].strip()} / {shown}" + (f"   ※ {'; '.join(note)}" if note else ""))

    partial = len(targets) < len(plans)
    print(f"\n{'만들 파일' if args.dry_run else '만든 파일'}: {len(targets)}개" + (f" (전체 {len(plans)}명 중)" if partial else ""))
    if duplicates:
        print("동명이인: " + ", ".join(f"{n} {c}명" for n, c in duplicates.items())
              + " -> 두 번째부터 _2, _3 을 붙임")
    if skipped:
        print("같은 사람 중복으로 건너뜀: " + ", ".join(
            f"{p['이름'].strip()} ({p['_행']}행 = {k['_행']}행과 같음)" for p, k in skipped))
    if warnings:
        print(f"확인 필요: {len(warnings)}개 파일에 빈 값이나 채우지 못한 자리가 있습니다.")


if __name__ == "__main__":
    main()
