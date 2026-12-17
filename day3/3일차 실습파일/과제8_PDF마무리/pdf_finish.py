"""수료증_전체.pdf 마무리: 쪽 번호본과 '사본' 워터마크본을 따로 만든다.

사용법
  python pdf_finish.py --preview   # 첫 쪽만 만들어 PNG 미리보기 저장 (확인용)
  python pdf_finish.py             # 전체 쪽으로 결과 PDF 두 개 저장

원본 수료증_전체.pdf는 읽기만 하고 절대 덮어쓰지 않는다.
"""
import sys
from pathlib import Path

import pymupdf

HERE = Path(__file__).resolve().parent
SRC = HERE / "수료증_전체.pdf"
OUT_NUM = HERE / "수료증_쪽번호.pdf"
OUT_COPY = HERE / "수료증_사본.pdf"
KOREAN_FONT = Path(r"C:\Windows\Fonts\malgunbd.ttf")  # 맑은 고딕 Bold

# 쪽 번호 설정
NUM_SIZE = 10
NUM_BOTTOM = 30  # 쪽 아래에서 기준선까지 거리(pt)

# 워터마크 설정
WM_TEXT = "사본"
WM_SIZE = 160
WM_GRAY = (0.85, 0.85, 0.85)  # 연한 회색
WM_ANGLE = 45  # 왼쪽 아래 → 오른쪽 위로 비스듬히


def add_page_number(page, n, total):
    text = f"{n} / {total}"
    w = pymupdf.get_text_length(text, fontname="helv", fontsize=NUM_SIZE)
    r = page.rect
    page.insert_text(
        ((r.width - w) / 2, r.height - NUM_BOTTOM),
        text, fontname="helv", fontsize=NUM_SIZE, color=(0, 0, 0),
    )


def add_watermark(page):
    font = pymupdf.Font(fontfile=str(KOREAN_FONT))
    page.insert_font(fontname="wmfont", fontfile=str(KOREAN_FONT))
    w = font.text_length(WM_TEXT, fontsize=WM_SIZE)
    c = page.rect.tl + (page.rect.br - page.rect.tl) / 2  # 쪽 중심
    # 글자 덩어리의 중심이 쪽 중심에 오도록 시작점을 잡고, 중심을 기준으로 회전
    start = pymupdf.Point(c.x - w / 2, c.y + WM_SIZE * 0.35)
    page.insert_text(
        start, WM_TEXT, fontname="wmfont", fontsize=WM_SIZE, color=WM_GRAY,
        morph=(c, pymupdf.Matrix(WM_ANGLE)),
        overlay=False,  # 기존 내용 '뒤'에 깔아서 글자를 가리지 않게
    )


def build(pages):
    """pages: 처리할 쪽 번호(0부터) 목록. 두 결과 문서를 돌려준다."""
    src = pymupdf.open(SRC)
    total = len(src)  # 미리보기여도 분모는 전체 쪽 수

    num_doc = pymupdf.open()
    num_doc.insert_pdf(src)
    copy_doc = pymupdf.open()
    copy_doc.insert_pdf(src)
    src.close()

    keep = sorted(pages)
    num_doc.select(keep)
    copy_doc.select(keep)
    for i, orig in enumerate(keep):
        add_page_number(num_doc[i], orig + 1, total)
        add_watermark(copy_doc[i])
    return num_doc, copy_doc


def main():
    preview = "--preview" in sys.argv
    total = pymupdf.open(SRC).page_count
    pages = [0] if preview else list(range(total))
    num_doc, copy_doc = build(pages)

    if preview:
        for doc, name in ((num_doc, "미리보기_쪽번호_1쪽.png"),
                          (copy_doc, "미리보기_사본_1쪽.png")):
            doc[0].get_pixmap(dpi=110).save(HERE / name)
            print("저장:", name)
    else:
        for doc, path in ((num_doc, OUT_NUM), (copy_doc, OUT_COPY)):
            assert path != SRC
            doc.save(path, garbage=3, deflate=True)
            print(f"저장: {path.name} ({doc.page_count}쪽)")


if __name__ == "__main__":
    main()
