"""텍스트 파일 내용을 텔레그램 봇으로 보낸다.

사용법
  python send_telegram.py 보고서.md      # 파일 내용 전송
  python send_telegram.py --chat-id     # 봇에게 말을 건 대화의 chat_id 확인
  python send_telegram.py --test        # 시험 메시지 한 줄 전송

비밀값은 이 폴더의 .env 에서 읽는다 (저장소에 올리지 않음).
  TELEGRAM_BOT_TOKEN=123456:ABC...
  TELEGRAM_CHAT_ID=123456789
"""
import json
import os
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
LIMIT = 4000  # 텔레그램 메시지 한 개 최대 4096자, 여유를 둠

# 인증서 검증은 그대로 하되, Python 3.13+의 엄격 검사(X509_STRICT)만 끈다.
# 학교·회사 네트워크의 보안 프록시 인증서가 이 검사에서 거부되기 때문.
SSL_CTX = ssl.create_default_context()
SSL_CTX.verify_flags &= ~ssl.VERIFY_X509_STRICT


def load_env():
    env_file = HERE / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    if not token:
        sys.exit(f"TELEGRAM_BOT_TOKEN 이 없습니다. {env_file} 에 적어 주세요.")
    return token, os.environ.get("TELEGRAM_CHAT_ID")


def call(token, method, params=None):
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = urllib.parse.urlencode(params).encode() if params else None
    try:
        with urllib.request.urlopen(url, data=data, timeout=30, context=SSL_CTX) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        sys.exit(f"텔레그램 오류 {e.code}: {body}")


def split(text):
    """줄 단위로 끊어 LIMIT 이하 조각으로 나눈다."""
    chunks, cur = [], ""
    for line in text.splitlines(keepends=True):
        while len(line) > LIMIT:  # 아주 긴 한 줄
            if cur:
                chunks.append(cur)
                cur = ""
            chunks.append(line[:LIMIT])
            line = line[LIMIT:]
        if len(cur) + len(line) > LIMIT:
            chunks.append(cur)
            cur = ""
        cur += line
    if cur.strip():
        chunks.append(cur)
    return chunks


def send(token, chat_id, text):
    if not chat_id:
        sys.exit("TELEGRAM_CHAT_ID 가 없습니다. 먼저 --chat-id 로 확인해 .env 에 적어 주세요.")
    parts = split(text)
    for i, part in enumerate(parts, 1):
        if len(parts) > 1:
            part = f"({i}/{len(parts)})\n{part}"
        call(token, "sendMessage", {
            "chat_id": chat_id,
            "text": part,
            "disable_web_page_preview": "true",
        })
    print(f"전송 완료: 메시지 {len(parts)}개")


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    token, chat_id = load_env()
    arg = sys.argv[1]
    if arg == "--chat-id":
        res = call(token, "getUpdates")
        chats = {u["message"]["chat"]["id"]: u["message"]["chat"].get("first_name", "")
                 for u in res.get("result", []) if "message" in u}
        if not chats:
            sys.exit("받은 메시지가 없습니다. 텔레그램에서 봇에게 아무 말이나 보낸 뒤 다시 실행하세요.")
        for cid, name in chats.items():
            print(f"chat_id={cid}  ({name})")
    elif arg == "--test":
        send(token, chat_id, "IT 뉴스 보고서 봇 연결 시험 메시지입니다.")
    else:
        path = Path(arg)
        if not path.exists():
            sys.exit(f"파일이 없습니다: {path}")
        send(token, chat_id, path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
