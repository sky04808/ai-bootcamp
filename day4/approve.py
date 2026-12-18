"""승인 후 공유: notify.py가 남긴 초안(pending_share.json)을 단체 채널로 보낸다.

사용법
  python approve.py         초안을 보여 주고, y를 입력하면 단체 채널로 공유
  python approve.py --yes   확인 질문 없이 공유 (내용을 이미 확인했을 때)

- 대기 중인 초안이 없으면 아무것도 보내지 않는다.
- 공유한 뒤에는 초안을 지워 같은 내용이 두 번 가지 않게 한다.
- 단체 채널 웹훅(DISCORD_SHARE_WEBHOOK_URL)은 이 파일에서만 쓴다.
"""

import argparse
import json
import os
import sys

from notify import PENDING_PATH, send, webhook_url


def main() -> None:
    parser = argparse.ArgumentParser(description="승인한 초안을 단체 채널로 공유합니다.")
    parser.add_argument("--yes", action="store_true", help="확인 질문 없이 공유")
    args = parser.parse_args()

    if not os.path.exists(PENDING_PATH):
        print("승인할 초안이 없습니다. 먼저 python notify.py 로 초안 알림을 보내세요.")
        return
    with open(PENDING_PATH, encoding="utf-8") as f:
        pending = json.load(f)

    print(f"--- 공유할 내용 ({pending['week']} 주, 초안 작성 {pending['created']}) ---")
    print(pending["content"])
    print("---")
    if not args.yes:
        try:
            answer = input("단체 채널로 공유할까요? (y/N) ").strip().lower()
        except EOFError:  # 입력을 받을 수 없는 곳(예약 실행, 자동 실행)에서는 공유하지 않는다
            print()
            print("입력을 받을 수 없어 공유하지 않았습니다. 내용을 확인했다면 python approve.py --yes 로 공유하세요.")
            sys.exit(0)
        if answer != "y":
            print("공유하지 않았습니다. 초안은 그대로 남아 있습니다.")
            sys.exit(0)

    send(webhook_url("DISCORD_SHARE_WEBHOOK_URL"), pending["content"])
    os.remove(PENDING_PATH)
    print("단체 채널에 공유했습니다. 초안을 지웠습니다.")


if __name__ == "__main__":
    main()
