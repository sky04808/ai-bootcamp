# CLAUDE.md — day4 공지 수집과 주간 리포트

학교 학사공지를 수집해서(`collect.py`) 주간 리포트 HTML로 만드는(`report.py`) 실습 폴더.

## 파일
- `collect.py` — 학사공지 목록 첫 페이지를 `notices.csv`로 수집 (robots.txt 확인, 요청 간격 1.5초, 글번호 idx로 중복 방지). 실패(접속 실패, robots.txt 거부, 결과 0건, 파일 읽기·저장 실패, 예상하지 못한 오류)하면 개인 채널 웹훅으로 알리고 종료 코드 1 (추가 실습 7). 성공·실패는 `run_log.txt`(커밋하지 않음)에 한 줄씩 기록. 저장은 임시 파일에 쓴 뒤 바꿔 넣어 실패해도 기존 CSV가 남는다. 알림에는 웹훅 주소와 사용자 폴더 경로를 넣지 않는다
- `notices.csv` — 제목, 날짜, 링크, 키워드 (utf-8-sig)
- `collect_detail.py` — 추가 실습 1: `notices.csv`의 최근 공지 5개 상세 페이지를 읽어 `notices_detail.csv`(제목, 날짜, 링크, 한 줄 요약, 본문 형태, 첨부) 저장. 본문이 이미지면 robots.txt가 허용하는 첨부 경로(`/bbs/`)에서 이미지·PDF를 `details/`에 받는다(커밋하지 않음). 본문 이미지 경로(`/data/`, `/cmsware/`)는 요청하지 않는다. 한 줄 요약은 사람(Claude)이 읽고 채우며, 다시 실행해도 유지된다
- `new_alert.py` — 추가 실습 2: `extra/공지샘플/notices_sample.xlsx`에서 `seen_links.txt`에 없는 공지만 골라 `alert.md` 맨 위에 기록하고 `seen_links.txt` 갱신. 같은 링크는 한 번만, 날짜는 YYYY-MM-DD로 통일, 0건이면 '새 공지 없음'. `seen_links.txt`가 없으면 원본 `seen_links.docx`로 처음 만든다 (원본 파일은 고치지 않음. 다시 연습하려면 `seen_links.txt` 삭제)
- `report.py` — `notices.csv`로 `report_<그 주 월요일>.html`과 `report.html` 생성. `--week YYYY-MM-DD`로 주 지정. 상세 표 위에 제목 검색창과 키워드 버튼(전체·장학·취업·마감)이 들어가며(추가 실습 6), JavaScript가 꺼져 있으면 검색창은 숨겨진다. '상세 목록 (N건)'은 거른 뒤에도 전체 건수를 유지한다. 인쇄(추가 실습 8)는 A4 세로, 검색창·버튼·차트 툴팁과 점선 숨김, 화면에서 걸러 둔 행도 모두 인쇄, 타일·차트·표의 행이 페이지 중간에 잘리지 않고 긴 표는 머리글을 다음 쪽에 다시 넣는다. 다크 모드와 좁은 화면 규칙은 화면에서만 적용해 인쇄는 항상 라이트 색. 인쇄 확인본은 `report_print.pdf`
- `notify.py` — 리포트 초안을 개인 채널 웹훅(`DISCORD_WEBHOOK_URL`)으로 보내고 공유할 내용을 `pending_share.json`에 저장. 그 주 공지 0건이면 보내지 않음. `--dry-run`으로 내용만 확인
- `approve.py` — `pending_share.json`이 있을 때만 단체 채널 웹훅(`DISCORD_SHARE_WEBHOOK_URL`)으로 공유하고 초안 삭제. 단체 채널로 보내는 코드는 이 파일에만 둔다
- `run.bat` — 예약 실행용(수집 → 리포트 → 초안 알림, 기록은 `run_log.txt`). 공용 PC라 작업 스케줄러에 등록하지 않고 방법만 README에 둔다
- `weekly_notice.md` — 연습 3: Playwright MCP로 정리한 이번 주 공지
- `report_anatomy.md` — 추가 실습 3: `report.html`의 HTML·CSS·JavaScript 위치와 개발자 도구 확인 결과
- `minipage/` — 추가 실습 4: 강의 원본 미니페이지를 복사해 고친 것 (카드 추가, 둥근 카드, 분류 필터와 건수). 바뀐 내용은 `minipage/CHANGES.md`. 미니페이지는 강의 원본의 색을 그대로 쓴다 (리포트 색 표는 리포트와 차트용)
- `playwright_pages.md` — 추가 실습 5: Playwright MCP로 학사공지 1~2페이지를 넘기며 정리한 표와 collect.py 비교. 화면 캡처는 `screenshots/`
- `stock_report.py` — KRX [개별지수 시세 추이] CSV(`data_*.csv`, cp949)로 주간 코스피 리포트 `stock_report_<월요일>.html` 생성. 파일을 받은 시각이 장 마감(15:30) 전이면 마지막 날 값을 '장중 잠정'으로 표시
- `stock_base.csv` — CSV에 지난주 종가가 없을 때 쓰는 기준값 (손으로 옮긴 값, 출처 열 필수)
- KRX 데이터는 사람이 브라우저에서 직접 내려받는다. 프로그램으로 KRX나 네이버 증권을 수집하지 않는다 (네이버 증권 robots.txt는 전체 금지)
- `4일차/` — 강의 자료 (커밋하지 않음)
- `extra/` — 강의 배포 추가 실습 파일(`공지샘플/`, `미니페이지/`). PPT 안내대로 여기에 풀어 둔다. 원본은 읽기만 하고 커밋하지 않음

## 리포트 색
리포트와 차트는 아래 색만 쓴다. 새 색을 추가하지 말고, 바꿀 때는 이 표와 `report.py`의 `.viz-root` CSS 변수를 함께 고친다.

| 역할 | CSS 변수 | 라이트 | 다크 |
|---|---|---|---|
| 페이지 배경 | `--page` | `#f9f9f9` | `#0b0b0b` |
| 카드·차트 배경 | `--surface` | `#ffffff` | `#191919` |
| 본문 글자 | `--text-primary` | `#191919` | `#efefef` |
| 보조 글자 (축, 설명, 출처) | `--text-secondary` | `#666666` | `#9c9c9c` |
| 눈금선 | `--grid` | `#e7e7e7` | `#303030` |
| 기준선·축 | `--axis` | `#c2c2c2` | `#474747` |
| 카드 테두리 | `--border` | `rgba(11,11,11,0.10)` | `rgba(255,255,255,0.10)` |
| 데이터 (선, 막대, 점) | `--series-1` | `#257de0` | `#338ced` |
| 강조 (머리말, 키워드 태그 테두리) | `--accent` | `#e2603f` | `#e2603f` |
| 상승 (주식 리포트 전용) | `--up` | `#ec4647` | `#eb6263` |
| 하락 (주식 리포트 전용) | `--down` | `#257de0` | `#338ced` |

- 차트 데이터는 `--series-1` 한 가지 색만 쓴다. 강조색(`--accent`)은 데이터에 쓰지 않는다.
- 예외: 주식 리포트의 등락률처럼 +/− 방향을 나타낼 때만 `--up`(빨강)과 `--down`(파랑)을 쓴다 (국내 관례). 색만으로 구분하지 않도록 값에 +/− 부호와 범례를 함께 표시한다.
- 글자는 항상 `--text-primary` 또는 `--text-secondary`를 쓴다. 데이터 색으로 글자를 칠하지 않는다.
- 상세 표의 검색창과 키워드 버튼도 표의 색만 쓴다: 입력칸 테두리 `--axis`, 버튼 테두리 `--border`, 선택된 버튼 테두리 `--accent`(키워드 태그 테두리와 같은 쓰임, 굵은 글씨도 함께 써서 색만으로 구분하지 않음), 배경 `--surface`, 글자 `--text-primary`.
- 다크 모드는 화면에서 `prefers-color-scheme: dark`일 때 다크 열의 값으로 바뀐다 (인쇄는 항상 라이트 열).
- 글꼴: `system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif`

## 규칙
- 수집: robots.txt 확인, 요청 간격 1초 이상, 처음에는 첫 페이지만. 접근이 거부되면 우회하지 않는다.
- 리포트 해석 문장은 데이터로 확인되는 사실만 쓴다 (과장 표현, 원인 추측 금지).
- 핵심 숫자와 상세 표 건수가 항상 일치해야 한다.
- 외부 라이브러리 없이 파이썬 표준 라이브러리만 쓴다. 차트는 SVG로 직접 그린다.
- 웹훅 주소 같은 비밀 정보는 `.env`에 두고 Git에 올리지 않는다.
