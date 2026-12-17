"""보고서/ 폴더의 PDF를 읽어 문서마다 3줄 요약 + 핵심 숫자(쪽 번호) + 공통점·차이 표를 만드는 스크립트.

    python summarize.py --dry-run   # 저장하지 않고 화면에만 보여주기
    python summarize.py             # output/요약.md 로 저장

- AI 없이 규칙으로 요약함: 제목·안내 문구·소제목을 빼고 남은 문장 중
  숫자가 많은 문장 3개를 원래 순서대로 고름. 모든 문서에 똑같이 있는 문장은 '공통점'으로 보냄.
- 핵심 숫자 = 문장 속 '숫자+단위' (예: 412,300명, 87.5%, 4.2점) 와 그 문장이 있는 쪽 번호.
- 손으로 정리한 연습4_PDF처리/요약.md 는 건드리지 않음.
"""

import argparse
import re
import sys
from pathlib import Path

from pypdf import PdfReader

HERE = Path(__file__).resolve().parent
SRC_DIR = HERE / "보고서"
OUT = HERE / "output" / "요약.md"

NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?(?:%|명|개|회|건|점|시간|분)")   # 단위가 붙은 숫자만
HEADING = re.compile(r"^\d+\.\s*\S+")
SKIP_NUMBER = re.compile(r"^5점$")          # '5점 만점'의 5점은 기준이라 핵심 숫자에서 뺌


def sentences(page_text):
    """한 쪽의 글을 문장 목록으로. 소제목·안내 문구는 뺌."""
    out = []
    for line in page_text.splitlines():
        line = re.sub(r"\s+", " ", line).strip()
        if not line or line.startswith("※") or (HEADING.match(line) and len(line) < 15):
            continue
        out.extend(s.strip() for s in re.split(r"(?<=다\.)\s+", line) if s.strip())
    return out


def read_report(path):
    pages = [p.extract_text() or "" for p in PdfReader(str(path)).pages]
    title = next(l.strip() for l in pages[0].splitlines() if l.strip())
    items = []                                     # (쪽, 문장)
    for no, text in enumerate(pages, 1):
        for s in sentences(text):
            if s != title:
                items.append((no, s))
    return {"file": path.name, "title": title, "pages": len(pages), "items": items}


def numbers_in(sentence):
    return [n.strip() for n in NUMBER.findall(sentence) if not SKIP_NUMBER.match(n.strip())]


def build(reports):
    # 모든 문서에 똑같이 있는 문장 -> 공통 문구 (요약에서는 뺌)
    common = set.intersection(*({s for _, s in r["items"]} for r in reports))
    lines = ["# 보고서 요약 (summarize.py 자동 생성)", "",
             f"- 대상: `보고서/` PDF {len(reports)}개",
             "- 요약 방법: 숫자가 많은 문장 3개를 원래 순서대로 고름 (AI 없이 규칙으로 뽑음)", ""]
    for i, r in enumerate(reports, 1):
        body = [(p, s) for p, s in r["items"] if s not in common]
        ranked = sorted(range(len(body)), key=lambda k: (-len(numbers_in(body[k][1])), k))[:3]
        r["summary"] = [body[k] for k in sorted(ranked)]
        r["numbers"] = [(n, p, s) for p, s in body for n in numbers_in(s)]
        lines += [f"## {i}. {r['title']} (`{r['file']}`)", "", "**3줄 요약**"]
        lines += [f"{k}. {s} (p.{p})" for k, (p, s) in enumerate(r["summary"], 1)]
        lines += ["", "**핵심 숫자**", "", "| 숫자 | 쪽 | 나온 문장 |", "|---|---|---|"]
        lines += [f"| {n} | p.{p} | {s} |" for n, p, s in r["numbers"]]
        lines.append("")

    lines += ["## 공통점과 차이", "", "### 공통점", "", "| 항목 | 내용 |", "|---|---|"]
    page_counts = {r["pages"] for r in reports}
    lines.append(f"| 쪽 수 | " + (f"모두 {page_counts.pop()}쪽" if len(page_counts) == 1
                                  else ", ".join(f"{r['file']} {r['pages']}쪽" for r in reports)) + " |")
    heads = [tuple(re.findall(r"^\s*\d+\.\s*([^\n]+?)\s*$", "\n".join(
        p.extract_text() or "" for p in PdfReader(str(SRC_DIR / r["file"])).pages), re.M)) for r in reports]
    if len(set(heads)) == 1:
        lines.append(f"| 목차 | 모두 {' → '.join(heads[0])} 순서 |")
    for s in sorted(common):
        lines.append(f"| 같은 문장 | {s} |")
    lines += ["", "### 차이", "", "| 문서 | 쪽 | 핵심 숫자 개수 | 만족도(점) | 이전 기간과 비교 | 가장 큰 숫자 |",
              "|---|---|---|---|---|---|"]
    for r in reports:
        scores = [n for n, _, _ in r["numbers"] if n.endswith("점")]
        compare = [s for _, s in r["items"] if re.search(r"전년|지난 학기|작년", s)]
        biggest = max(r["numbers"], key=lambda t: float(re.sub(r"[^\d.]", "", t[0]) or 0), default=("-", 0, ""))
        lines.append(f"| {r['title']} | {r['pages']} | {len(r['numbers'])} | {', '.join(scores) or '없음'} | "
                     f"{'있음' if compare else '없음'} | {biggest[0]} (p.{biggest[1]}) |")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description="보고서 PDF 요약")
    parser.add_argument("--dry-run", action="store_true", help="저장하지 않고 화면에만 보여주기")
    args = parser.parse_args()
    files = sorted(SRC_DIR.glob("*.pdf"))
    if not files:
        sys.exit(f"PDF가 없습니다: {SRC_DIR}")
    md = build([read_report(f) for f in files])
    if args.dry_run:
        print(f"[미리보기] {OUT} 에 저장하지 않았습니다. 실행하면 아래 내용으로 저장합니다.\n")
        print(md)
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(md, encoding="utf-8")
    print(f"저장: {OUT}  (PDF {len(files)}개 요약)")


if __name__ == "__main__":
    main()
