"""sample_downloads 폴더를 확장자별 하위 폴더로 정리하는 스크립트.

기본은 미리보기(dry-run)입니다. 파일은 옮기지 않고 어디로 갈지만 출력합니다.
실제로 옮기려면 --apply 를 붙이세요.

- 같은 이름의 파일이 있으면 덮어쓰지 않고 _1, _2 ... 를 붙입니다.
- 설치 파일(.exe, .msi 등)은 옮기지 않고 그대로 둡니다.
- --rename 을 주면 "YYYY-MM-DD_원래이름" 으로 바꿔서 옮깁니다 (날짜는 파일 수정 날짜).
  이미 날짜로 시작하는 이름(2026-12-01_, 20261201_ 등)에는 날짜를 또 붙이지 않습니다.
- --apply 로 실제 이동한 내역은 이 스크립트 옆의 log.txt 에 덧붙여 기록합니다.

    python organize.py                      # 미리보기 (./sample_downloads)
    python organize.py D:/some/folder       # 다른 폴더 미리보기
    python organize.py --apply              # 실제로 이동
    python organize.py --rename             # 이름도 바꾸는 미리보기
    python organize.py --rename --apply     # 이름 바꾸며 실제로 이동
"""

import argparse
import re
import sys
from datetime import datetime
import unicodedata
from pathlib import Path

# ── 정리 규칙: 여기만 고치면 됩니다 ──────────────────────────────
RULES = {
    "이미지": {".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp", ".svg", ".heic"},
    "문서": {".pdf", ".doc", ".docx", ".hwp", ".hwpx", ".txt", ".md", ".rtf"},
    "스프레드시트": {".xls", ".xlsx", ".csv"},
    "프레젠테이션": {".ppt", ".pptx", ".key"},
    "압축파일": {".zip", ".rar", ".7z", ".tar", ".gz", ".alz", ".egg"},
    "동영상": {".mp4", ".mov", ".avi", ".mkv", ".wmv"},
    "음악": {".mp3", ".wav", ".flac", ".m4a", ".aac"},
    "코드": {".py", ".js", ".ts", ".html", ".css", ".json", ".java", ".c", ".cpp"},
}
OTHER = "기타"          # 어느 규칙에도 맞지 않는 파일
EXCLUDE_EXTS = {".exe", ".msi", ".dmg", ".pkg", ".appx", ".msix"}  # 설치 파일: 옮기지 않음
# 이름 앞에 이미 날짜가 있는지: 2026-12-01, 2026_12_01, 2026.12.01, 20261201
DATE_PREFIX = re.compile(r"^(19|20)\d{2}([-_.]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?!\d)")
LOG_FILE = Path(__file__).resolve().parent / "log.txt"
SKIP_PREFIXES = (".", "~$")  # 숨김 파일, Office 임시 파일은 건드리지 않음
# ────────────────────────────────────────────────────────────────


def display_width(text: str) -> int:
    """한글 등 전각 문자는 2칸으로 계산 (출력 줄맞춤용)."""
    return sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in text)


def category_for(path: Path) -> str:
    ext = path.suffix.lower()
    for folder, exts in RULES.items():
        if ext in exts:
            return folder
    return OTHER


def unique_target(target: Path, taken: set) -> Path:
    """같은 이름이 이미 있거나 이번에 쓰기로 한 이름이면 _1, _2 ... 를 붙인다."""
    candidate, n = target, 1
    while candidate.exists() or candidate in taken:
        candidate = target.with_name(f"{target.stem}_{n}{target.suffix}")
        n += 1
    return candidate


def new_name(path: Path) -> str:
    """수정 날짜를 앞에 붙인 이름. 이미 날짜로 시작하면 그대로 둔다."""
    if DATE_PREFIX.match(path.name):
        return path.name
    modified = datetime.fromtimestamp(path.stat().st_mtime)
    return f"{modified:%Y-%m-%d}_{path.name}"


def plan(root: Path, rename: bool = False):
    moves, excluded, taken = [], [], set()
    for f in sorted(root.iterdir(), key=lambda p: p.name.lower()):
        if not f.is_file() or f.name.startswith(SKIP_PREFIXES) or f == LOG_FILE:
            continue
        if f.suffix.lower() in EXCLUDE_EXTS:
            excluded.append(f)
            continue
        name = new_name(f) if rename else f.name
        dest = unique_target(root / category_for(f) / name, taken)
        taken.add(dest)
        moves.append((f, dest))
    return moves, excluded


def move(src: Path, dest: Path):
    """옮기기 직전에 한 번 더 확인해서, 그 사이 생긴 파일도 덮어쓰지 않는다."""
    dest.parent.mkdir(exist_ok=True)
    if dest.exists():
        raise FileExistsError(f"이미 있음: {dest.name}")
    src.rename(dest)


def write_log(root: Path, results, excluded):
    with LOG_FILE.open("a", encoding="utf-8") as log:
        log.write(f"[{datetime.now():%Y-%m-%d %H:%M:%S}] 정리: {root}\n")
        for src, dest, error in results:
            target = dest.relative_to(root)
            if error:
                log.write(f"  실패  {src.name} -> {target} ({error})\n")
            else:
                log.write(f"  이동  {src.name} -> {target}\n")
        for f in excluded:
            log.write(f"  제외  {f.name} (설치 파일)\n")
        ok = sum(1 for *_, e in results if not e)
        log.write(f"  합계: 이동 {ok}, 실패 {len(results) - ok}, 제외 {len(excluded)}\n\n")


def main():
    parser = argparse.ArgumentParser(description="다운로드 폴더 정리")
    parser.add_argument("folder", nargs="?", default="sample_downloads")
    parser.add_argument("--apply", action="store_true", help="실제로 파일을 이동")
    parser.add_argument("--rename", action="store_true",
                        help='옮기면서 이름을 "YYYY-MM-DD_원래이름"으로 변경 (수정 날짜 기준)')
    args = parser.parse_args()

    root = Path(args.folder).resolve()
    if not root.is_dir():
        sys.exit(f"폴더를 찾을 수 없습니다: {root}")

    moves, excluded = plan(root, rename=args.rename)
    if not moves and not excluded:
        print("정리할 파일이 없습니다.")
        return

    mode = "이동" if args.apply else "미리보기 (실제로 옮기지 않음)"
    print(f"[{mode}] {root}\n")
    names = [src.name for src, _ in moves] + [f.name for f in excluded]
    width = max(display_width(n) for n in names)

    results = []
    for src, dest in moves:
        pad = " " * (width - display_width(src.name))
        error = None
        if args.apply:
            try:
                move(src, dest)
            except OSError as e:
                error = str(e)
        results.append((src, dest, error))
        note = f"  ※ 실패: {error}" if error else ""
        print(f"  {src.name}{pad}  ->  {dest.relative_to(root)}{note}")
    for f in excluded:
        pad = " " * (width - display_width(f.name))
        print(f"  {f.name}{pad}  ->  (제외: 설치 파일, 그대로 둠)")

    counts = {}
    for _, dest, error in results:
        if not error:
            counts[dest.parent.name] = counts.get(dest.parent.name, 0) + 1
    summary = ", ".join(f"{k} {v}개" for k, v in sorted(counts.items())) or "이동 없음"
    failed = sum(1 for *_, e in results if e)
    print(f"\n요약: {summary}" + (f", 제외 {len(excluded)}개" if excluded else "")
          + (f", 실패 {failed}개" if failed else ""))

    if args.apply:
        write_log(root, results, excluded)
        print(f"기록: {LOG_FILE}")
    else:
        flag = " --rename" if args.rename else ""
        print(f"실제로 옮기려면:  python organize.py{flag} --apply")


if __name__ == "__main__":
    main()
