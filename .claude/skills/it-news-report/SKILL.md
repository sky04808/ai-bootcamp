---
name: it-news-report
description: 오늘의 IT 뉴스를 웹에서 찾아 보고서로 정리하고 텔레그램으로 보낸다
disable-model-invocation: true
---
경로는 모두 저장소 루트(`C:\vibe`) 기준이다. 현재 폴더가 다르면 `git rev-parse --show-toplevel` 로 루트를 찾아 그 기준으로 실행한다.

오늘 날짜 기준 IT 뉴스 보고서를 만들어 텔레그램으로 보낸다.
$ARGUMENTS 가 있으면 그 주제(예: AI, 반도체, 보안)에 집중하고, 없으면 IT 전반을 다룬다.

## 1. 수집
- WebSearch로 오늘(없으면 최근 24시간) IT 뉴스를 찾는다. 국내 기사와 해외 기사를 함께 검색한다.
- 검색어 예: "IT 뉴스 오늘", "AI news today", "반도체 뉴스", "tech news {오늘 날짜}"
- 중요한 기사는 WebFetch로 본문을 열어 내용을 확인한다. 제목만 보고 쓰지 않는다.
- 같은 사건을 다룬 기사는 하나로 묶는다. 7~10건을 고른다.
- 날짜가 오늘·어제가 아닌 기사는 뺀다.

## 2. 보고서 작성
- 파일: `day6/it_news/YYYY-MM-DD.md` (폴더가 없으면 만든다. 같은 날 다시 만들면 덮어쓴다)
- 텔레그램에서 읽기 좋게 일반 텍스트로 쓴다. `#`, `**`, 표는 쓰지 않는다.
- 형식:

```
[IT 뉴스 브리핑] YYYY-MM-DD

오늘의 한 줄: (가장 중요한 흐름 한 문장)

1. 제목
- 무슨 일: 사실 위주 1~2문장, 숫자는 단위와 함께
- 왜 중요한가: 1문장
- 출처: 매체명 링크

2. ...

정리: 오늘 뉴스에서 보이는 흐름 2~3줄
생성: YYYY-MM-DD HH:MM / 기사 N건
```

- 기사에서 확인된 사실만 쓴다. 추측, 과장 표현('충격', '역대급')은 쓰지 않는다.
- 모든 항목에 출처 링크를 단다. 링크를 확인하지 못한 항목은 넣지 않는다.

## 3. 전송
- 보고서 내용을 사용자에게 먼저 보여 주지 않고 바로 보낸다 (이 커맨드를 부른 것이 전송 승인이다).
- 실행: `python .claude/skills/it-news-report/send_telegram.py day6/it_news/YYYY-MM-DD.md`
- 실패하면 오류 메시지를 그대로 알려 주고 다시 시도하지 않는다. 토큰이나 chat_id가 없다는 오류면 아래 준비 방법을 안내한다.
- 끝나면 보고서 파일 경로, 기사 수, 전송된 메시지 수를 알려 준다.

## 준비 방법 (처음 한 번)
1. 텔레그램에서 @BotFather → /newbot → 봇 토큰 받기
2. `.claude/skills/it-news-report/.env` 에 `TELEGRAM_BOT_TOKEN=토큰` 저장
3. 만든 봇에게 아무 메시지나 보낸 뒤 `python .claude/skills/it-news-report/send_telegram.py --chat-id`
4. 나온 번호를 `.env` 에 `TELEGRAM_CHAT_ID=번호` 로 추가, `--test` 로 확인
