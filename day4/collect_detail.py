"""추가 실습 1: 최근 공지 5개의 상세 페이지를 읽어 notices_detail.csv로 저장한다.

사용법
  python collect_detail.py          notices.csv에서 최근 5개 (날짜가 늦은 순)
  python collect_detail.py -n 3     개수 지정 (최대 5)

- 요청 전에 robots.txt로 그 주소가 허용되는지 확인하고, 요청 사이 1.5초 기다린다.
- 본문 글자는 details/<글번호>.txt 에 저장한다.
- 본문이 이미지라 글자가 거의 없으면, robots.txt가 허용하는 첨부파일 경로(/bbs/)에서
  이미지나 PDF 첨부를 details/ 에 받는다. 본문 이미지 경로(/data/, /cmsware/)는
  robots.txt가 막고 있으므로 요청하지 않는다.
- '한 줄 요약' 열은 본문을 읽고 사람(또는 Claude)이 채운다. 다시 실행해도 이미 적은
  요약은 지우지 않는다.
"""

import argparse
import csv
import html
import os
import re
import time
import urllib.request
import urllib.robotparser
from urllib.parse import urljoin

from collect import BASE, USER_AGENT, clean, post_id

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
LIST_CSV = os.path.join(BASE_DIR, "notices.csv")
OUTPUT = os.path.join(BASE_DIR, "notices_detail.csv")
DETAIL_DIR = os.path.join(BASE_DIR, "details")
DELAY = 1.5        # 요청 사이 대기(초)
MAX_COUNT = 5      # 처음에는 5개까지만
SHORT_TEXT = 100   # 본문 글자가 이보다 적으면 이미지 본문으로 보고 첨부를 받는다
READABLE = (".png", ".jpg", ".jpeg", ".pdf")
FIELDS = ["제목", "날짜", "링크", "한 줄 요약", "본문 형태", "첨부"]

_robots = urllib.robotparser.RobotFileParser()
_last_request = 0.0


def polite_get(url: str, check_robots: bool = True) -> bytes:
    """robots.txt를 지키고, 직전 요청과 DELAY초 이상 간격을 두고 가져온다."""
    global _last_request
    if check_robots and not _robots.can_fetch(USER_AGENT, url):
        raise PermissionError(f"robots.txt가 막은 주소라 요청하지 않음: {url}")
    wait = DELAY - (time.monotonic() - _last_request)
    if wait > 0:
        time.sleep(wait)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.read()
    finally:
        _last_request = time.monotonic()


def parse_detail(page: str) -> dict:
    view = page.split('<div class="board_view">', 1)[-1].split("<!-- end board view", 1)[0]
    # 본문은 첨부 목록 앞까지. 첨부가 없는 글은 board_view 끝까지
    content = re.search(r'<div class="view_content">(.*?)(?:<ul class="attach">|\Z)', view, re.S)
    body_html = content.group(1) if content else ""
    body = clean(re.sub(r"<(br|/p|/div|/li|/tr)[^>]*>", "\n", body_html))
    images = len(re.findall(r"<img\b", view))
    attach = [
        (urljoin(BASE, html.unescape(href)), clean(name))
        for href, name in re.findall(r'<a href="(/bbs/nfupload_down\.php\?[^"]+)">(.*?)</a>', view, re.S)
    ]
    kind = "글자" if len(body) >= SHORT_TEXT else ""
    if images:
        kind = f"{kind}+이미지" if kind else "이미지"
    return {"body": body, "kind": kind or "글자 적음", "attach": attach}


def load_existing() -> dict:
    if not os.path.exists(OUTPUT):
        return {}
    with open(OUTPUT, newline="", encoding="utf-8-sig") as f:
        return {post_id(r["링크"]): r for r in csv.DictReader(f)}


def recent_notices(n: int) -> list[dict]:
    with open(LIST_CSV, newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    # 날짜가 늦은 순, 같은 날이면 글번호가 큰(나중에 쓴) 순
    def order(r):
        pid = post_id(r["링크"])
        return r["날짜"], int(pid) if pid.isdigit() else 0
    rows.sort(key=order, reverse=True)
    return rows[:n]


def main() -> None:
    parser = argparse.ArgumentParser(description="최근 공지의 상세 페이지를 읽어 notices_detail.csv로 저장합니다.")
    parser.add_argument("-n", type=int, default=MAX_COUNT, help=f"읽을 공지 수 (최대 {MAX_COUNT})")
    args = parser.parse_args()
    n = max(1, min(args.n, MAX_COUNT))

    try:
        robots = polite_get(BASE + "/robots.txt", check_robots=False)
    except OSError as e:
        raise SystemExit(f"robots.txt를 확인하지 못해 수집하지 않습니다: {e}")
    _robots.parse(robots.decode("utf-8", "replace").splitlines())
    os.makedirs(DETAIL_DIR, exist_ok=True)
    existing = load_existing()
    out = []

    for r in recent_notices(n):
        pid = post_id(r["링크"])
        print(f"[{r['날짜']}] {r['제목']}")
        try:
            d = parse_detail(polite_get(r["링크"]).decode("utf-8", "replace"))
        except OSError as e:  # PermissionError(robots 차단)도 OSError에 포함
            print(f"  건너뜀: {e}")
            if pid in existing:  # 전에 저장한 줄(요약 포함)은 그대로 남긴다
                out.append(existing[pid])
            continue

        with open(os.path.join(DETAIL_DIR, f"{pid}.txt"), "w", encoding="utf-8") as f:
            f.write(d["body"])
        print(f"  본문 {len(d['body'])}자, 형태: {d['kind']}, 첨부 {len(d['attach'])}개")

        if len(d["body"]) < SHORT_TEXT:
            # 이미지 본문이면 읽을 수 있는 첨부(이미지 > PDF 순) 하나만 받는다
            files = sorted((a for a in d["attach"] if a[1].lower().endswith(READABLE)),
                           key=lambda a: a[1].lower().endswith(".pdf"))
            for url, name in files[:1]:
                path = os.path.join(DETAIL_DIR, f"{pid}{os.path.splitext(name)[1].lower()}")
                if os.path.exists(path):
                    print(f"  첨부 이미 있음: {os.path.basename(path)}")
                    continue
                try:
                    data = polite_get(url)  # 다 받은 뒤에만 파일을 만든다
                except OSError as e:
                    print(f"  첨부 건너뜀: {e}")
                    continue
                with open(path, "wb") as f:
                    f.write(data)
                print(f"  첨부 받음: {os.path.basename(path)} ({name})")

        out.append({
            "제목": r["제목"], "날짜": r["날짜"], "링크": r["링크"],
            "한 줄 요약": existing.get(pid, {}).get("한 줄 요약", ""),
            "본문 형태": d["kind"],
            "첨부": " | ".join(name for _, name in d["attach"]),
        })

    with open(OUTPUT, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(out)
    empty = sum(1 for o in out if not o["한 줄 요약"])
    print(f"{len(out)}건 저장 -> notices_detail.csv (요약이 비어 있는 글 {empty}건: details/ 를 읽고 채우기)")


if __name__ == "__main__":
    main()
