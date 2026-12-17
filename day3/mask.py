"""참가자 명단의 개인정보를 가린 공유용 사본을 만든다.

사용법:
    python mask.py              # output/참가자명단_공유용.xlsx 저장
    python mask.py --preview 5  # 저장하지 않고 원본 → 가림 결과 미리보기만

원본 파일은 읽기만 하며, 실행 전후 SHA-256 해시를 비교해 변경 여부를 확인한다.
"""
import argparse
import hashlib
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

BASE = Path(__file__).resolve().parent
SOURCE = BASE / "3일차 실습파일" / "공통" / "참가자명단.xlsx"
OUTPUT = BASE / "output" / "참가자명단_공유용.xlsx"

# 가릴 열 이름 → 가림 규칙. 열을 추가하려면 여기에 한 줄 넣으면 된다.
# 시트에 없는 열은 경고만 출력하고 건너뛴다.
MASK_COLUMNS = {
    "이름": "name",
    "연락처": "phone",
    # "학번": "student_id",
    # "이메일": "email",
}


# ---------------------------------------------------------------- 가림 규칙
def mask_name(value):
    s = str(value).strip()
    n = len(s)
    if n <= 1:
        return "*" * n
    if n == 2:
        return s[0] + "*"
    return s[0] + "*" * (n - 2) + s[-1]


def mask_phone(value):
    """숫자만 뽑아 가운데 자리를 ****로 바꾼다. 하이픈·공백·점 유무와 무관."""
    digits = re.sub(r"\D", "", str(value))
    if isinstance(value, (int, float)) and not digits.startswith("0"):
        digits = "0" + digits  # 숫자로 저장돼 앞자리 0이 사라진 경우
    if len(digits) == 11:                      # 010-1234-5678
        head = digits[:3]
    elif len(digits) == 10:                    # 02-1234-5678 / 011-123-4567
        head = digits[:2] if digits.startswith("02") else digits[:3]
    elif len(digits) == 9 and digits.startswith("02"):  # 02-123-4567
        head = digits[:2]
    else:                                      # 알 수 없는 형식: 끝 4자리만 남김
        return "*" * max(len(digits) - 4, 0) + digits[-4:]
    return f"{head}-****-{digits[-4:]}"


def mask_student_id(value):
    """학번: 앞 4자리(입학년도)만 남긴다. 예) 20231234 → 2023****"""
    s = str(value).strip()
    return s[:4] + "*" * max(len(s) - 4, 0)


def mask_email(value):
    """이메일: 아이디 첫 글자만 남긴다. 예) hong@ex.com → h***@ex.com"""
    s = str(value).strip()
    if "@" not in s:
        return mask_student_id(s)
    local, domain = s.split("@", 1)
    return local[:1] + "*" * max(len(local) - 1, 1) + "@" + domain


RULES = {
    "name": mask_name,
    "phone": mask_phone,
    "student_id": mask_student_id,
    "email": mask_email,
}


def apply_rule(rule, value):
    if value is None or str(value).strip() == "":
        return value
    return RULES[rule](value)


# ---------------------------------------------------------------- 보조 함수
def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def find_columns(ws):
    """헤더(1행)에서 가릴 열의 위치를 찾는다. {열번호: (열이름, 규칙)}"""
    header = {str(c.value).strip(): c.column for c in ws[1] if c.value is not None}
    found = {}
    for name, rule in MASK_COLUMNS.items():
        if rule not in RULES:
            sys.exit(f"[오류] '{name}' 열의 규칙 '{rule}'이 RULES에 없습니다.")
        if name in header:
            found[header[name]] = (name, rule)
        else:
            print(f"[경고] 시트에 '{name}' 열이 없어 건너뜁니다.")
    return found


def pick_preview_rows(ws, n):
    """눈여겨볼 행(이름 길이≠3, 학년 미기재 등)을 먼저 고르고 나머지는 앞에서부터 채운다."""
    header = [c.value for c in ws[1]]
    rows = list(ws.iter_rows(min_row=2, values_only=True))
    rows = [r for r in rows if any(v is not None for v in r)]

    def col(r, name):
        return r[header.index(name)] if name in header else None

    def is_special(r):
        name, grade = col(r, "이름"), col(r, "학년")
        return (name is not None and len(str(name).strip()) != 3) or \
               (grade is not None and not isinstance(grade, int))

    special = [r for r in rows if is_special(r)]
    normal = [r for r in rows if not is_special(r)]
    return header, (special + normal)[:n]


def preview(n):
    ws = load_workbook(SOURCE, read_only=True, data_only=True).worksheets[0]
    cols = find_columns(ws)
    header, rows = pick_preview_rows(ws, n)
    by_name = {name: rule for _, (name, rule) in cols.items()}

    print(f"\n미리보기 {len(rows)}명 (파일 저장 안 함)\n")
    print(" | ".join(f"{h}(원본 → 가림)" if h in by_name else str(h) for h in header))
    for r in rows:
        cells = []
        for h, v in zip(header, r):
            cells.append(f"{v} → {apply_rule(by_name[h], v)}" if h in by_name else str(v))
        print(" | ".join(cells))


def run():
    if OUTPUT.resolve() == SOURCE.resolve():
        sys.exit("[오류] 출력 경로가 원본과 같습니다.")

    before = sha256(SOURCE)
    print(f"원본 해시(전): {before}")

    wb = load_workbook(SOURCE)  # 서식 유지를 위해 일반 모드로 연다(저장은 다른 경로로만)
    total = 0
    for ws in wb.worksheets:
        cols = find_columns(ws)
        for row in ws.iter_rows(min_row=2):
            for cell in row:
                if cell.column in cols:
                    new = apply_rule(cols[cell.column][1], cell.value)
                    if new != cell.value:
                        cell.value = new
                        cell.number_format = "@"  # 가린 값은 텍스트로
                        total += 1

    OUTPUT.parent.mkdir(exist_ok=True)
    wb.save(OUTPUT)
    print(f"저장: {OUTPUT}  (가린 셀 {total}개)")

    after = sha256(SOURCE)
    print(f"원본 해시(후): {after}")
    if before != after:
        sys.exit("[경고] 원본 파일이 변경되었습니다!")
    print("원본 변경 없음 확인.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", type=int, metavar="N", help="저장 없이 N명만 미리보기")
    args = ap.parse_args()
    if args.preview:
        preview(args.preview)
    else:
        run()
