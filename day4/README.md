# day4 공지 수집과 주간 리포트

대구가톨릭대학교 학사공지를 수집해서 주간 리포트를 만들고, Discord로 알림을 보냅니다.
단체 채널 공유는 사람이 승인했을 때만 합니다.

## 흐름

```
collect.py  →  notices.csv  →  report.py  →  report.html
                                   ↓
                              notify.py  →  개인 채널 (초안, 승인 대기)
                                   ↓ 사람이 내용 확인
                              approve.py →  단체 채널 (공유)
```

| 파일 | 하는 일 |
|---|---|
| `collect.py` | 학사공지 목록 첫 페이지를 `notices.csv`로 수집 (robots.txt 확인, 요청 간격 1.5초, 중복 방지). 실패하면 개인 채널로 오류 알림, `run_log.txt`에 기록 |
| `collect_detail.py` | 최근 공지 5개 상세 페이지를 읽어 `notices_detail.csv`로 저장 (한 줄 요약: 대상 / 기한) |
| `new_alert.py` | 공지샘플에서 이미 본 글(`seen_links.txt`)을 빼고 새 공지만 `alert.md`에 기록 |
| `report.py` | `report_<월요일>.html`과 `report.html` 생성. `--week YYYY-MM-DD`로 주 지정. 상세 표에 제목 검색과 키워드 버튼. 인쇄·PDF 저장은 A4 세로로 검색창 없이 (`report_print.pdf`) |
| `notify.py` | 개인 채널로 초안 알림. 그 주 공지가 0건이면 보내지 않음. 공유할 내용을 `pending_share.json`에 저장 |
| `approve.py` | `pending_share.json`이 있을 때만 단체 채널로 공유하고 초안을 지움 |
| `run.bat` | 예약 실행용: 수집 → 리포트 → 초안 알림. 기록은 `run_log.txt` |
| `weekly_notice.md` | 연습 3: Playwright MCP로 정리한 이번 주 공지 |
| `report_anatomy.md` | 추가 실습 3: `report.html` 구조(HTML, CSS, JavaScript 위치) 정리 |
| `minipage/` | 추가 실습 4: 미니페이지 세 파일 바꾸기 (분류 필터 완성). 기록은 `minipage/CHANGES.md` |
| `playwright_pages.md` | 추가 실습 5: Playwright로 1~2페이지 수집 표, 캡처(`screenshots/`), MCP 없이 한 결과와 비교 |
| `stock_report.py` | KRX CSV로 주간 코스피 리포트 생성 |

## 처음 설정

1. Discord에서 채널 두 개의 웹후크 URL을 발급합니다 (채널 편집 → 연동 → 웹후크).
2. `day4/.env`에 넣습니다.
   ```
   DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...        # 개인 채널 (초안)
   DISCORD_SHARE_WEBHOOK_URL=https://discord.com/api/webhooks/...  # 단체 채널 (공유)
   ```
3. `git status`에 `.env`가 보이지 않는지 확인합니다 (`.gitignore`에 등록되어 있음).

## 직접 실행

```
python collect.py
python report.py
python notify.py --dry-run   # 보낼 내용만 확인
python notify.py             # 개인 채널로 초안
python approve.py            # 내용 확인 후 y 입력 → 단체 채널로 공유
```

## 예약 실행 등록 방법

매주 월요일 오전 10시에 `run.bat`을 실행합니다 (강의자료 예시는 9시, 이 실습에서는 10시로 정함). 공유는 자동으로 하지 않으므로, 알림을 받은 뒤 `python approve.py`를 직접 실행합니다.

**Windows (명령 프롬프트)**
```
schtasks /create /tn "주간리포트" /tr "C:\vibe\day4\run.bat" /sc weekly /d MON /st 10:00
schtasks /query /tn "주간리포트"     # 등록 확인
schtasks /run /tn "주간리포트"       # 지금 한 번 실행해 보기
schtasks /delete /tn "주간리포트" /f # 등록 해제
```

**macOS (`crontab -e`)**
```
0 10 * * 1  cd ~/vibe/day4 && python3 collect.py && python3 report.py && python3 notify.py
```

주의
- 컴퓨터가 켜져 있어야 실행됩니다.
- 실습실(공용) PC에는 등록하지 않고 방법만 확인합니다. 등록했다면 사용이 끝날 때 `schtasks /delete`로 지웁니다.

## 지키는 규칙

- 수집: robots.txt 확인, 요청 간격 1초 이상, 첫 페이지만. 거부되면 우회하지 않음
- 웹훅 주소는 `.env`에만 두고 코드, 메시지, 화면 출력에 넣지 않음
- 단체 채널로 보내는 코드는 `approve.py` 한 곳뿐
- 알림과 리포트 문장은 데이터로 확인되는 사실만
