"""대구가톨릭대 학사공지(https://www.cu.ac.kr/plaza/notice/lesson) 첫 페이지 수집기.

- robots.txt 확인 후 허용된 경우에만 수집
- 요청 사이 1초 이상 대기
- 제목에 '장학', '취업', '마감'이 들어가면 표시
- 결과는 notices.csv (Excel에서 한글이 깨지지 않도록 utf-8-sig)
- 중복 방지: 이미 notices.csv에 있는 글(같은 글번호 idx)은 다시 저장하지 않음
"""

import base64
import csv
import os
import html
import re
import time
import urllib.request
import urllib.robotparser
from urllib.parse import urljoin

BASE = "https://www.cu.ac.kr"
LIST_URL = BASE + "/plaza/notice/lesson"
USER_AGENT = "Mozilla/5.0 (compatible; study-collector)"
KEYWORDS = ["장학", "취업", "마감"]
DELAY = 1.5  # 요청 사이 대기(초)
OUTPUT = "notices.csv"


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.read().decode("utf-8", errors="replace")


def check_robots() -> bool:
    rp = urllib.robotparser.RobotFileParser()
    rp.parse(fetch(BASE + "/robots.txt").splitlines())
    return rp.can_fetch(USER_AGENT, LIST_URL)


def clean(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def post_id(link: str) -> str:
    """링크의 mv_data(base64)를 풀어 글번호 idx를 꺼낸다.

    mv_data에는 startPage, listNo도 들어 있어 같은 글이라도 링크 문자열이
    달라질 수 있으므로, 중복 판단은 링크 전체가 아니라 idx로 한다.
    """
    m = re.search(r"mv_data=([^&|]+)", link)
    if m:
        data = m.group(1)
        decoded = base64.b64decode(data + "=" * (-len(data) % 4)).decode("utf-8", "replace")
        idx = re.search(r"idx=(\d+)", decoded)
        if idx:
            return idx.group(1)
    return link  # 형식이 다르면 링크 자체를 기준으로


def load_existing() -> list[dict]:
    if not os.path.exists(OUTPUT):
        return []
    with open(OUTPUT, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def parse(page: str) -> list[dict]:
    tbody = re.search(r"<tbody>(.*?)</tbody>", page, re.S)
    if not tbody:
        return []
    rows = []
    for tr in re.findall(r"<tr>(.*?)</tr>", tbody.group(1), re.S):
        link = re.search(r"<a href='([^']*mode=view[^']*)'[^>]*>(.*?)</a>", tr, re.S)
        date = re.search(r"<td>\s*(\d{4}/\d{2}/\d{2})\s*</td>", tr)
        if not (link and date):
            continue
        title = clean(link.group(2))
        found = [k for k in KEYWORDS if k in title]
        rows.append({
            "제목": title,
            "날짜": date.group(1),
            "링크": urljoin(BASE, html.unescape(link.group(1))),
            "키워드": ",".join(found),
        })
    return rows


def main() -> None:
    if not check_robots():
        print("robots.txt가 이 페이지 수집을 허용하지 않아 중단합니다.")
        return
    print("robots.txt 확인: 수집 허용")

    time.sleep(DELAY)  # robots.txt 요청과 목록 요청 사이 대기
    collected = parse(fetch(LIST_URL))  # 첫 페이지만

    existing = load_existing()
    seen = {post_id(n["링크"]) for n in existing}
    new = []
    for n in collected:
        pid = post_id(n["링크"])
        if pid not in seen:  # 이미 저장된 글이거나 이번 수집에서 겹친 글은 건너뜀
            seen.add(pid)
            new.append(n)
    notices = existing + new

    with open(OUTPUT, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=["제목", "날짜", "링크", "키워드"])
        writer.writeheader()
        writer.writerows(notices)

    print(f"이번 수집: {len(collected)}건 / 새 글: {len(new)}건 / 전체 저장: {len(notices)}건 -> {OUTPUT}")
    for k in KEYWORDS:
        hits = [n for n in notices if k in n["키워드"]]
        print(f"  {k}: {len(hits)}건")
        for n in hits:
            print(f"    - [{n['날짜']}] {n['제목']}")


if __name__ == "__main__":
    main()
