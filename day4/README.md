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
| `stock_report.py` | KRX CSV로 주간 코스피 리포트 생성. CSV(`data_*.csv`)는 브라우저에서 직접 받고 올리지 않음, 지난주 종가가 없으면 `stock_base.csv` 사용 |

## 4일차 (12/18) 한 일

강의자료(연습 1~4)와 추가 실습 PPT(추가 실습 1~8)를 풀었습니다.

| 과제 | 한 일 | 결과 |
|---|---|---|
| 연습 1 웹 데이터 수집 | robots.txt를 확인하고 학사공지 첫 페이지를 수집, 글번호로 중복 방지 | `collect.py`, `notices.csv` |
| 연습 2 자동 리포트 | 주간 공지 리포트(핵심 숫자, SVG 차트, 상세 표), `--week`로 지난주 리포트. 복습으로 KRX 코스피 주간 리포트 | `report.py`, `report.html`, `stock_report.py` |
| 연습 3 MCP | Playwright MCP로 학사공지를 열어 이번 주 공지 정리 (첨부 PDF로 날짜 확인) | `weekly_notice.md` |
| 연습 4 알림과 예약 실행 | 개인 채널로 초안 알림 → 사람이 확인 → 단체 채널 공유. 예약 실행은 방법만 정리 (공용 PC라 등록하지 않음) | `notify.py`, `approve.py`, `run.bat` |
| 추가 1 상세 읽기 | 최근 공지 5개 상세 페이지의 대상·기한을 한 줄로 요약 | `collect_detail.py`, `notices_detail.csv` |
| 추가 2 새 글만 알리기 | 공지샘플에서 이미 본 글을 빼고 새 글만 기록 (중복 링크 제거, 날짜 통일) | `new_alert.py`, `alert.md` |
| 추가 3 리포트 뜯어보기 | 개발자 도구로 HTML·CSS·JavaScript 위치 확인 | `report_anatomy.md` |
| 추가 4 미니페이지 | 카드 추가, 둥근 카드, 분류 필터와 건수 | `minipage/`, `minipage/CHANGES.md` |
| 추가 5 여러 페이지 | Playwright로 1~2페이지를 넘기며 수집하고 collect.py와 비교 | `playwright_pages.md`, `screenshots/` |
| 추가 6 검색 기능 | 리포트 상세 표에 제목 검색과 키워드 버튼 (거른 뒤 'N건 중 M건 표시') | `report.py` |
| 추가 7 실패 알림 | 접속 실패·robots.txt 거부·결과 0건·파일 읽기/저장 실패 때 개인 채널로 알림, `run_log.txt`에 기록 | `collect.py` |
| 추가 8 인쇄용 디자인 | A4 세로, 인쇄 때 검색창 숨김, 차트·표 잘림 방지, 다크 모드여도 진한 글자 | `report.py`, `report_print.pdf` |

배운 점
- HTML은 내용, CSS는 모양, JavaScript는 동작을 맡는다. 리포트는 세 가지를 `report.py`가 한 파일에 써넣으므로 고칠 때도 `report.py`를 고친다
- 예약 실행은 알림과 짝을 이뤄야 한다. 실패해도 조용히 지나가지 않도록 '결과 0건'도 실패로 본다 (틀린 주소에도 학교 서버는 404 대신 정상 응답을 준다)
- 자동으로 보내는 것은 나에게만, 여러 사람에게 보내는 것은 사람이 확인한 뒤에

## 처음 설정

Python 3.14로 만들고 확인했습니다. 외부 라이브러리 없이 표준 라이브러리만 써서 `pip install`은 필요 없습니다.

1. Discord에서 채널 두 개의 웹훅 URL을 발급합니다 (채널 편집 → 연동 → 웹후크).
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

python report.py --week 2026-12-07   # 지난주 리포트
python collect_detail.py             # 추가 실습 1: 최근 공지 5개 상세
python new_alert.py --dry-run        # 추가 실습 2: 새 공지만 확인 (기록하지 않음)
python stock_report.py               # 코스피 주간 리포트 (data_*.csv 필요)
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

- 수집: robots.txt 확인, 요청 간격 1초 이상, 프로그램 수집은 첫 페이지만(추가 실습 5만 Playwright로 2페이지까지). 거부되면 우회하지 않음, 로그인이 필요한 페이지는 다루지 않음
- 웹훅 주소는 `.env`에만 두고 코드, 메시지, 화면 출력에 넣지 않음
- 단체 채널로 보내는 코드는 `approve.py` 한 곳뿐
- 알림과 리포트 문장은 데이터로 확인되는 사실만
