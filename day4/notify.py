"""주간 리포트 초안 알림을 개인 채널(Discord 웹훅)로 보낸다.

사용법
  python notify.py                     이번 주 리포트 초안 알림
  python notify.py --week 2026-12-14   그 날짜가 속한 주
  python notify.py --dry-run           보내지 않고 보낼 내용만 출력

동작
  - 그 주 공지가 0건이면 알림을 보내지 않는다.
  - 보낸 뒤 단체 채널에 공유할 내용을 pending_share.json에 저장한다.
    단체 채널로는 approve.py를 실행했을 때만 보낸다 (승인 절차).

웹훅 주소는 .env에서 읽는다 (DISCORD_WEBHOOK_URL). 주소는 화면이나 메시지에 쓰지 않는다.
"""

import argparse
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request

import report

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ENV_PATH = os.path.join(BASE_DIR, ".env")
PENDING_PATH = os.path.join(BASE_DIR, "pending_share.json")
MAX_TITLES = 10  # Discord 메시지가 너무 길어지지 않도록


def load_env() -> dict:
    """.env의 KEY=VALUE 줄을 읽는다 (표준 라이브러리만 사용)."""
    values = {}
    if not os.path.exists(ENV_PATH):
        return values
    with open(ENV_PATH, encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def webhook_url(key: str) -> str:
    url = load_env().get(key, "")
    if not url:
        sys.exit(f".env에 {key} 값이 없습니다. 웹훅 주소를 넣은 뒤 다시 실행하세요.")
    return url


def send(url: str, content: str) -> None:
    """웹훅으로 메시지를 보낸다. 실패하면 오류 내용만 보여 주고 종료한다 (주소는 출력하지 않음)."""
    body = json.dumps({
        "content": content,
        "allowed_mentions": {"parse": []},  # @everyone 같은 호출이 울리지 않게
    }).encode("utf-8")
    req = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/json",
        # Discord는 파이썬 기본 User-Agent를 막으므로 이름을 붙인다
        "User-Agent": "DiscordBot (weekly-notice-report, 1.0)",
    })
    try:
        with urllib.request.urlopen(req, timeout=15):
            pass
    except urllib.error.HTTPError as e:
        hint = {400: "메시지 형식 오류", 401: "주소가 잘못됨", 404: "주소 오타 또는 삭제된 웹훅",
                429: "너무 자주 보냄, 잠시 후 다시"}.get(e.code, "")
        sys.exit(f"알림 전송 실패: HTTP {e.code} {hint}".rstrip())
    except urllib.error.URLError as e:
        sys.exit(f"알림 전송 실패: 네트워크 오류 ({e.reason})")
    except OSError as e:  # 응답을 기다리다 시간 초과 등 (TimeoutError는 URLError가 아님)
        sys.exit(f"알림 전송 실패: 네트워크 오류 ({type(e).__name__})")


def build_message(rows: list[dict], start: dt.date, end: dt.date) -> str:
    """데이터로 확인되는 사실만 담은 알림 문구."""
    week = sorted(report.in_range(rows, start, end), key=lambda r: r["date"], reverse=True)
    lines = [f"주간 리포트 완료, 새 공지 {len(week)}건 ({start:%m/%d} ~ {end:%m/%d})"]
    for r in week[:MAX_TITLES]:
        tags = f" [{', '.join(r['keywords'])}]" if r["keywords"] else ""
        lines.append(f"- {r['date']:%m/%d} {r['제목']}{tags}")
    if len(week) > MAX_TITLES:
        lines.append(f"- 외 {len(week) - MAX_TITLES}건")
    lines.append(f"출처: {report.SOURCE_NAME} {report.SOURCE_URL}")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="주간 리포트 초안 알림을 개인 채널로 보냅니다.")
    parser.add_argument("--week", type=report.parse_week, help="이 날짜가 속한 주 (YYYY-MM-DD)")
    parser.add_argument("--dry-run", action="store_true", help="보내지 않고 내용만 출력")
    args = parser.parse_args()

    now = dt.datetime.now(report.KST)
    start, end = report.week_range(args.week or now.date())
    rows = report.load_notices()
    count = len(report.in_range(rows, start, end))

    if count == 0:
        print(f"{start} ~ {end} 새 공지 0건: 알림을 보내지 않습니다.")
        return

    message = build_message(rows, start, end)
    draft = "[초안 · 승인 대기] approve.py를 실행하면 단체 채널에 공유됩니다.\n" + message

    if args.dry_run:
        print("--- 개인 채널로 보낼 내용 (dry-run, 보내지 않음) ---")
        print(draft)
        return

    send(webhook_url("DISCORD_WEBHOOK_URL"), draft)
    with open(PENDING_PATH, "w", encoding="utf-8") as f:
        json.dump({"week": f"{start}", "created": f"{now:%Y-%m-%d %H:%M}", "content": message},
                  f, ensure_ascii=False, indent=2)
    print(f"개인 채널로 초안 알림을 보냈습니다 (새 공지 {count}건).")
    print("내용을 확인한 뒤 python approve.py 를 실행하면 단체 채널에 공유됩니다.")


if __name__ == "__main__":
    main()
