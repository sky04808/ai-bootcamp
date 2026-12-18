"""대구가톨릭대 학사공지(https://www.cu.ac.kr/plaza/notice/lesson) 첫 페이지 수집기.

- robots.txt 확인 후 허용된 경우에만 수집
- 요청 사이 1초 이상 대기
- 제목에 '장학', '취업', '마감'이 들어가면 표시
- 결과는 notices.csv (Excel에서 한글이 깨지지 않도록 utf-8-sig)
- 중복 방지: 이미 notices.csv에 있는 글(같은 글번호 idx)은 다시 저장하지 않음
- 실패 알림: 접속 실패, robots.txt 거부, 결과 0건, 파일 읽기·저장 실패, 예상하지 못한 오류가 나면
  개인 채널 웹훅(.env의 DISCORD_WEBHOOK_URL)으로 오류 종류와 내용을 보낸다.
  알림에는 웹훅 주소나 사용자 폴더 경로를 넣지 않는다.
- 실행 기록: 성공과 실패를 run_log.txt에 한 줄씩 남긴다
"""

import base64
import csv
import datetime as dt
import os
import html
import re
import sys
import time
import urllib.error
import urllib.request
import urllib.robotparser
from urllib.parse import urljoin

BASE = "https://www.cu.ac.kr"
LIST_URL = BASE + "/plaza/notice/lesson"
USER_AGENT = "Mozilla/5.0 (compatible; study-collector)"
KEYWORDS = ["장학", "취업", "마감"]
DELAY = 1.5  # 요청 사이 대기(초)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))  # 어디서 실행해도 같은 폴더에 저장
OUTPUT = os.path.join(BASE_DIR, "notices.csv")
LOG_PATH = os.path.join(BASE_DIR, "run_log.txt")
KST = dt.timezone(dt.timedelta(hours=9))


class CollectError(Exception):
    """알림으로 보낼 실패. kind는 실패 종류, detail은 사람이 읽을 설명."""

    def __init__(self, kind: str, detail: str):
        super().__init__(f"{kind}: {detail}")
        self.kind, self.detail = kind, detail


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


def error_text(e: Exception) -> str:
    """오류를 짧은 설명으로. 웹훅 주소와 사용자 폴더 경로는 지운다."""
    if isinstance(e, urllib.error.HTTPError):
        text = f"HTTP {e.code} {e.reason}"
    elif isinstance(e, urllib.error.URLError):
        text = f"접속 불가 ({e.reason})"
    elif isinstance(e, OSError) and e.strerror:
        text = f"{e.strerror} ({os.path.basename(e.filename or '')})" if e.filename else e.strerror
    else:
        text = f"{type(e).__name__}: {e}"
    text = re.sub(r"https://\S*discord\S*/api/webhooks/\S+", "[웹훅 주소 삭제]", text)
    return text.replace(os.path.expanduser("~"), "~")


def write_csv(notices: list[dict]) -> None:
    """임시 파일에 다 쓴 다음 바꿔 넣는다. 중간에 실패해도 기존 notices.csv는 그대로 남는다."""
    tmp = OUTPUT + ".tmp"
    try:
        with open(tmp, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.DictWriter(f, fieldnames=["제목", "날짜", "링크", "키워드"])
            writer.writeheader()
            writer.writerows(notices)
        os.replace(tmp, OUTPUT)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def run() -> str:
    """수집 한 번. 성공하면 요약 문장을, 실패하면 CollectError를 낸다."""
    try:
        allowed = check_robots()
    except OSError as e:
        raise CollectError("사이트 접속 실패", f"robots.txt를 받지 못함 - {error_text(e)}")
    if not allowed:
        raise CollectError("수집 중단", "robots.txt가 이 페이지 수집을 허용하지 않음 (우회하지 않음)")
    print("robots.txt 확인: 수집 허용")

    time.sleep(DELAY)  # robots.txt 요청과 목록 요청 사이 대기
    try:
        page = fetch(LIST_URL)  # 첫 페이지만
    except OSError as e:
        raise CollectError("사이트 접속 실패", f"목록 페이지를 받지 못함 - {error_text(e)}")
    collected = parse(page)
    if not collected:
        raise CollectError("결과 0건", "목록에서 공지를 하나도 찾지 못함 (페이지 구조가 바뀌었을 수 있음). notices.csv는 그대로 둠")

    try:
        existing = load_existing()
        seen = {post_id(n["링크"]) for n in existing}  # '링크' 열이 없으면 KeyError
    except (OSError, csv.Error, KeyError) as e:  # 엑셀에서 열어 두면 읽기부터 막힌다
        raise CollectError("파일 읽기 실패", f"기존 notices.csv를 읽지 못함 - {error_text(e)} (다른 프로그램에서 열려 있거나 열 이름이 바뀌었는지 확인). 파일은 그대로 둠")
    new = []
    for n in collected:
        pid = post_id(n["링크"])
        if pid not in seen:  # 이미 저장된 글이거나 이번 수집에서 겹친 글은 건너뜀
            seen.add(pid)
            new.append(n)
    notices = existing + new

    try:
        write_csv(notices)
    except OSError as e:
        raise CollectError("저장 실패", f"notices.csv에 쓰지 못함 - {error_text(e)} (파일이 다른 프로그램에서 열려 있는지 확인). 기존 파일은 그대로 둠")

    print(f"이번 수집: {len(collected)}건 / 새 글: {len(new)}건 / 전체 저장: {len(notices)}건 -> notices.csv")
    for k in KEYWORDS:
        hits = [n for n in notices if k in n["키워드"]]
        print(f"  {k}: {len(hits)}건")
        for n in hits:
            print(f"    - [{n['날짜']}] {n['제목']}")
    return f"수집 {len(collected)}건, 새 글 {len(new)}건, 전체 {len(notices)}건"


def log(line: str) -> None:
    """run_log.txt에 한 줄 남긴다.

    run.bat은 이 프로그램의 출력을 run_log.txt로 보내면서 파일을 잡고 있어
    Windows에서는 여기서 같은 파일을 열 수 없다. 그때는 같은 한 줄을 화면 출력으로
    내보내 run.bat의 기록에 들어가게 한다.
    """
    entry = f"{dt.datetime.now(KST):%Y-%m-%d %H:%M:%S} collect.py {line}"
    try:
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write(entry + "\n")
    except OSError:
        print(entry, flush=True)


def alert_failure(kind: str, detail: str) -> None:
    """개인 채널로 실패 알림. 알림이 안 가도 수집 실패 기록은 남긴다."""
    try:
        import notify  # 웹훅 전송은 notify.py의 함수를 같이 쓴다
    except Exception as e:
        print(f"알림 생략: notify.py를 불러오지 못함 ({error_text(e)})", file=sys.stderr)
        log(f"알림 생략 (notify.py를 불러오지 못함: {error_text(e)})")
        return

    url = notify.load_env().get("DISCORD_WEBHOOK_URL", "")
    if not url:
        print("알림 생략: .env에 DISCORD_WEBHOOK_URL이 없습니다.", file=sys.stderr)
        log("알림 생략 (웹훅 주소 없음)")
        return
    message = (f"[수집 실패] collect.py · {dt.datetime.now(KST):%Y-%m-%d %H:%M}\n"
               f"종류: {kind}\n내용: {detail}\n"
               f"확인: day4/run_log.txt")
    try:
        notify.send(url, message)
        log("실패 알림 보냄")
    except SystemExit as e:  # notify.send는 전송 실패 시 안내와 함께 종료한다
        print(e, file=sys.stderr)
        log(f"실패 알림도 보내지 못함 ({e})")
    except Exception as e:  # 그 밖의 오류로 알림이 안 가도 실패 기록과 종료 코드 1은 지킨다
        print(f"알림 전송 실패: {error_text(e)}", file=sys.stderr)
        log(f"실패 알림도 보내지 못함 ({error_text(e)})")


def main() -> None:
    try:
        summary = run()
    except CollectError as e:
        kind, detail = e.kind, e.detail
    except Exception as e:  # 예상하지 못한 오류도 알림으로 받는다
        kind, detail = "예상하지 못한 오류", error_text(e)
    else:
        log(f"성공 - {summary}")
        return
    print(f"수집 실패 - {kind}: {detail}", file=sys.stderr)
    log(f"실패 - {kind}: {detail}")
    alert_failure(kind, detail)
    sys.exit(1)  # run.bat이 실패를 알 수 있도록


if __name__ == "__main__":
    main()
