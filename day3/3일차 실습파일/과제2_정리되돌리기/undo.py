"""정리된폴더/log.txt 기록을 보고 파일을 원래 위치·이름으로 되돌린다.

    python undo.py           # 미리보기 (아무것도 바꾸지 않음)
    python undo.py --apply   # 실제로 되돌리기

규칙
- 기록의 'sample_downloads/' 는 실제 폴더 '정리된폴더/' 로 바꿔 읽는다.
- 맨 아래 기록부터 거꾸로 되돌린다.
- 원래 위치와 옮긴 위치가 같은 줄은 옮기지 않고 '이미 제자리' 로 센다.
- 되돌릴 자리에 같은 이름이 있으면 덮어쓰지 않고 '충돌' 로 남긴다.
- 되돌린 뒤 비게 된 폴더는 지운다 (파일이 남은 폴더는 그대로).
- --apply 로 실행한 내역은 이 스크립트 옆의 undo_log.txt 에 덧붙인다.
"""
import csv
import sys
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent
ROOT = BASE / "정리된폴더"
LOG_IN = ROOT / "log.txt"
LOG_OUT = BASE / "undo_log.txt"
LOG_PREFIX = "sample_downloads/"     # 기록에 적힌 폴더 이름


def to_real(path_in_log):
    p = path_in_log.strip().replace("\\", "/")
    if not p.startswith(LOG_PREFIX):
        raise ValueError(f"'{LOG_PREFIX}' 로 시작하지 않는 경로: {path_in_log}")
    return ROOT / p[len(LOG_PREFIX):]


def rel(p):
    return p.relative_to(ROOT).as_posix()


def read_log():
    with LOG_IN.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))
    header, body = rows[0], [r for r in rows[1:] if any(c.strip() for c in r)]
    records = []
    for lineno, r in enumerate(body, 2):          # 파일 줄 번호 (머리글이 1행)
        when, orig, moved = r[0], r[1], r[2]
        records.append({"line": lineno, "time": when,
                        "orig": to_real(orig), "moved": to_real(moved)})
    return header, records


def plan(records):
    """거꾸로 따라가며 할 일을 정한다. 실제 파일 상태를 흉내 내서 충돌도 미리 찾는다."""
    present = {p for p in ROOT.rglob("*") if p.is_file()}
    steps = []
    for rec in reversed(records):
        src, dst = rec["moved"], rec["orig"]
        if src == dst:
            status = "이미 제자리"
        elif src not in present:
            status = "원본 없음"
        elif dst in present:
            status = "충돌"
        else:
            status = "되돌림" + (" (이름 복원)" if src.name != dst.name else "")
            present.discard(src)
            present.add(dst)
        steps.append({**rec, "status": status})

    # 되돌린 뒤 비게 될 폴더: 파일을 꺼낸 폴더 중 남은 파일이 없는 곳
    emptied = set()
    for s in steps:
        if s["status"].startswith("되돌림"):
            d = s["moved"].parent
            while d != ROOT and not any(d in p.parents for p in present):
                emptied.add(d)
                d = d.parent
    return steps, sorted(emptied, key=lambda d: len(d.parts), reverse=True)


def main():
    apply = "--apply" in sys.argv
    header, records = read_log()
    steps, emptied = plan(records)

    title = "실행" if apply else "미리보기 (아직 아무것도 바꾸지 않음)"
    print(f"===== {title} =====")
    for s in steps:
        print(f"[{s['line']:>2}행] {s['status']:<13} {rel(s['moved'])}  ->  {rel(s['orig'])}")

    if apply:
        for s in steps:
            if s["status"].startswith("되돌림"):
                s["orig"].parent.mkdir(parents=True, exist_ok=True)
                if s["orig"].exists():                      # 그 사이에 생겼으면 덮어쓰지 않음
                    s["status"] = "충돌"
                    continue
                s["moved"].rename(s["orig"])
        removed = []
        for d in emptied:
            if d.is_dir() and not any(d.iterdir()):
                d.rmdir()
                removed.append(d)
    else:
        removed = emptied

    counts = {}
    for s in steps:
        key = "되돌림" if s["status"].startswith("되돌림") else s["status"]
        counts[key] = counts.get(key, 0) + 1
    total = len(steps)

    print()
    print("지울 빈 폴더:" if not apply else "지운 빈 폴더:",
          ", ".join(rel(d) + "/" for d in removed) or "없음")
    print("남기는 폴더:", ", ".join(sorted({rel(s['orig'].parent) + '/' for s in steps
                                        if s['orig'].parent != ROOT})) or "없음")
    print()
    print("처리 내역: " + ", ".join(f"{k} {v}건" for k, v in counts.items()))
    print(f"처리 {total}건 {'=' if total == len(records) else '≠'} log.txt 기록 {len(records)}줄")
    if counts.get("충돌") or counts.get("원본 없음"):
        print("※ 충돌·원본 없음 항목은 옮기지 않았습니다. 직접 확인하세요.")

    if apply:
        with LOG_OUT.open("a", encoding="utf-8") as log:
            log.write(f"[{datetime.now():%Y-%m-%d %H:%M:%S}] 되돌리기: {ROOT}\n")
            for s in steps:
                log.write(f"  {s['status']}  {rel(s['moved'])} -> {rel(s['orig'])}  (log.txt {s['line']}행)\n")
            for d in removed:
                log.write(f"  빈 폴더 삭제  {rel(d)}/\n")
            log.write("  합계: " + ", ".join(f"{k} {v}" for k, v in counts.items())
                      + f" / 기록 {len(records)}줄\n\n")
        print(f"내역 저장: {LOG_OUT.name}")
    else:
        print("\n확인했으면  python undo.py --apply  로 실제로 되돌립니다.")


if __name__ == "__main__":
    main()
