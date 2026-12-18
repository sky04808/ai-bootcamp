# CLAUDE.md — day4 공지 수집과 주간 리포트

학교 학사공지를 수집해서(`collect.py`) 주간 리포트 HTML로 만드는(`report.py`) 실습 폴더.

## 파일
- `collect.py` — 학사공지 목록 첫 페이지를 `notices.csv`로 수집 (robots.txt 확인, 요청 간격 1.5초, 글번호 idx로 중복 방지)
- `notices.csv` — 제목, 날짜, 링크, 키워드 (utf-8-sig)
- `report.py` — `notices.csv`로 `report_<그 주 월요일>.html`과 `report.html` 생성. `--week YYYY-MM-DD`로 주 지정
- `4일차/` — 강의 자료 (커밋하지 않음)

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

- 차트 데이터는 `--series-1` 한 가지 색만 쓴다. 강조색(`--accent`)은 데이터에 쓰지 않는다.
- 글자는 항상 `--text-primary` 또는 `--text-secondary`를 쓴다. 데이터 색으로 글자를 칠하지 않는다.
- 다크 모드는 `prefers-color-scheme: dark`일 때 다크 열의 값으로 바뀐다.
- 글꼴: `system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif`

## 규칙
- 수집: robots.txt 확인, 요청 간격 1초 이상, 처음에는 첫 페이지만. 접근이 거부되면 우회하지 않는다.
- 리포트 해석 문장은 데이터로 확인되는 사실만 쓴다 (과장 표현, 원인 추측 금지).
- 핵심 숫자와 상세 표 건수가 항상 일치해야 한다.
- 외부 라이브러리 없이 파이썬 표준 라이브러리만 쓴다. 차트는 SVG로 직접 그린다.
- 웹훅 주소 같은 비밀 정보는 `.env`에 두고 Git에 올리지 않는다.
