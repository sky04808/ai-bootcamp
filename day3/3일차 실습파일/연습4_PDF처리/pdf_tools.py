"""PDF 합치기 / 장별로 나누기 (pypdf 사용).

    python pdf_tools.py merge            # 수료증 PDF를 이름순으로 합쳐 수료증_전체.pdf
    python pdf_tools.py merge --dry-run  # 합칠 순서만 보여주기
    python pdf_tools.py split            # 학과안내.pdf 를 장마다 나눠 저장
    python pdf_tools.py split --dry-run  # 나눌 페이지 범위만 보여주기

- merge: ../연습3_문서생성/output/수료증_pdf/*.pdf 를 파일 이름(가나다)순으로 합침.
         사람마다 책갈피(목차)를 달아 PDF 뷰어에서 이름으로 찾아갈 수 있게 함.
- split: 각 쪽 맨 위 줄이 'N장 ...' 이면 그 쪽부터 새 장으로 보고, 다음 장 앞까지를 한 파일로.
         첫 장 앞의 쪽(표지·목차)은 '학과안내_0_표지목차.pdf' 로 따로 저장.
         목차에 적힌 장 제목과 실제 찾은 장이 다르면 멈춤.
- 결과는 output/ 에 저장. 원본 PDF는 읽기만 함.
"""

import argparse
import re
import sys
from pathlib import Path

from pypdf import PdfReader, PdfWriter

HERE = Path(__file__).resolve().parent
CERT_DIR = HERE.parent / "연습3_문서생성" / "output" / "수료증_pdf"
GUIDE = HERE / "학과안내.pdf"
OUT_DIR = HERE / "output"
CHAPTER = re.compile(r"^\s*(\d+)\s*장\s+(.+?)\s*$")


def merge(dry_run: bool = False):
    files = sorted(CERT_DIR.glob("*.pdf"), key=lambda p: p.stem)   # 김민준 -> 김민준_2 순서
    if not files:
        sys.exit(f"PDF가 없습니다: {CERT_DIR}")
    if dry_run:
        print(f"[미리보기] {CERT_DIR} 의 PDF {len(files)}개를 이 순서로 output/수료증_전체.pdf 에 합칩니다.")
        print("순서: " + ", ".join(f.stem.removeprefix("수료증_") for f in files))
        return
    writer = PdfWriter()
    for f in files:
        start = len(writer.pages)
        writer.append(str(f))
        writer.add_outline_item(title=f.stem.removeprefix("수료증_"), page_number=start)
    OUT_DIR.mkdir(exist_ok=True)
    out = OUT_DIR / "수료증_전체.pdf"
    with out.open("wb") as fh:
        writer.write(fh)
    print(f"합침: {len(files)}개 -> {out} ({len(writer.pages)}쪽)")
    print("순서: " + ", ".join(f.stem.removeprefix("수료증_") for f in files[:5]) + " ... "
          + ", ".join(f.stem.removeprefix("수료증_") for f in files[-3:]))


def first_line(page) -> str:
    lines = [l for l in (page.extract_text() or "").splitlines() if l.strip()]
    return lines[0].strip() if lines else ""


def split(dry_run: bool):
    reader = PdfReader(str(GUIDE))
    n = len(reader.pages)

    # 장이 시작하는 쪽 찾기
    starts = []
    for i, page in enumerate(reader.pages):
        m = CHAPTER.match(first_line(page))
        if m:
            starts.append((i, int(m.group(1)), m.group(2)))
    if not starts:
        sys.exit("'N장 ...' 으로 시작하는 쪽을 찾지 못했습니다.")

    # 목차와 맞춰 보기: 목차 쪽 글자에 'N장 제목' 이 모두 있어야 함
    toc_text = re.sub(r"\s+", "", "".join((reader.pages[i].extract_text() or "") for i in range(starts[0][0])))
    missing = [f"{no}장 {title}" for _, no, title in starts if re.sub(r"\s+", "", f"{no}장{title}") not in toc_text]
    if starts[0][0] > 0 and missing:
        sys.exit(f"목차에 없는 장이 있습니다: {missing}")

    parts = []
    if starts[0][0] > 0:
        parts.append(("학과안내_0_표지목차.pdf", 0, starts[0][0] - 1, "표지·목차"))
    for k, (i, no, title) in enumerate(starts):
        end = starts[k + 1][0] - 1 if k + 1 < len(starts) else n - 1
        parts.append((f"학과안내_{no}장_{re.sub(r'[\\/:*?\"<>|\s]+', '', title)}.pdf", i, end, f"{no}장 {title}"))

    print(f"{GUIDE.name}: 전체 {n}쪽\n")
    for name, a, b, label in parts:
        pages = f"{a + 1}쪽" if a == b else f"{a + 1}~{b + 1}쪽"
        print(f"  {pages:<8} {label:<14} -> {name}")
    covered = sum(b - a + 1 for _, a, b, _ in parts)
    print(f"\n  나눈 쪽 합계 {covered}쪽 / 원본 {n}쪽" + ("" if covered == n else "  ※ 맞지 않음"))
    if dry_run:
        print("\n(미리보기만 했습니다. 저장하려면 --dry-run 없이 실행)")
        return

    OUT_DIR.mkdir(exist_ok=True)
    for name, a, b, _ in parts:
        writer = PdfWriter()
        for i in range(a, b + 1):
            writer.add_page(reader.pages[i])
        with (OUT_DIR / name).open("wb") as fh:
            writer.write(fh)
    print(f"\n저장: {OUT_DIR}  ({len(parts)}개 파일)")


def main():
    parser = argparse.ArgumentParser(description="PDF 합치기 / 나누기")
    parser.add_argument("command", choices=["merge", "split"])
    parser.add_argument("--dry-run", action="store_true", help="저장하지 않고 미리보기만")
    args = parser.parse_args()
    merge(args.dry_run) if args.command == "merge" else split(args.dry_run)


if __name__ == "__main__":
    main()
