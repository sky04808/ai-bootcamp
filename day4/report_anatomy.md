# 추가 실습 3: report.html 뜯어보기

대상: `report.html` (2026-12-14 주, `report.py`로 생성). 2026-12-18에 브라우저 개발자 도구와 같은 방식으로 확인했습니다.

## 완료 조건: 세 가지가 각각 어디에 있는가

- **HTML**: `report.html` 한 파일의 `<body>` 안. `header`(제목), `div.tiles`(핵심 숫자 3개), `section.card`(요약), `div.grid2`(차트 2칸), `section.card.detail-card`(상세 목록: 검색창 `div.filter-bar`와 표), `footer`(생성 시각, 출처) 순서
- **CSS**: 별도 `style.css` 파일 없이 `<head>` 안의 `<style>` 태그 하나. 색은 `.viz-root`의 CSS 변수(`--series-1` 등)로 정하고, 다크 모드는 `@media screen and (prefers-color-scheme: dark)`(화면에서만), 인쇄는 `@page`와 `@media print`(추가 실습 8에서 A4 세로·검색창 숨김으로 보강)
- **JavaScript**: 별도 `app.js` 파일 없이 `</body>` 바로 앞의 인라인 `<script>` 하나(59줄). 차트에 마우스를 올리면 `#tip` 말풍선에 값을 띄우고 선 그래프에 세로 안내선(`.crosshair`)을 보여 줌. 추가 실습 6에서 상세 표의 제목 검색과 키워드 버튼 거르기가 같은 `<script>`에 더해짐 (처음 확인할 때는 차트 부분만 21줄)

세 가지가 한 파일에 들어 있는 이유: 리포트를 파일 하나로 주고받기 쉽게 하려고 `report.py`가 HTML 안에 CSS와 JavaScript를 함께 써넣습니다.

## 1. Elements: 무엇이 어떤 태그인가

| 화면에서 보이는 것 | 태그 |
|---|---|
| 핵심 숫자 (이 주의 공지 2건, 지난주 1건, 키워드 포함 0건) | `div.tiles` 안의 `div.tile` 3개 |
| 요일별 공지 수 차트 | `<svg class="chart">` 안에 `line`(눈금선·축), `text`(눈금 글자), `path.line`(선), `circle.dot`(점 5개: 월~금), `rect.hit`(마우스 영역 7개) |
| 키워드별 공지 수 차트 | 이번 주는 키워드 공지가 0건이라 막대 차트 대신 `p.chart-empty` 안내 문구 |
| 차트 아래 '표로 보기' | `<details>` 안의 `<table>` (요일 7행, 키워드 3행) |
| 상세 목록 검색창·키워드 버튼 (추가 실습 6) | `div.filter-bar` 안의 `input#q`, `div.kw-buttons`의 `button` 4개. JavaScript가 켜질 때만 보이고 인쇄에서는 숨김 |
| 상세 목록 표 | `table.detail` (2행, 머리말 '상세 목록 (2건)'과 일치) |

차트는 이미지 파일이나 외부 라이브러리가 아니라 `report.py`가 직접 그린 **SVG**입니다.

## 2. Styles: 색 하나 바꿔 보기

- `.viz-root`의 `--series-1`을 `#257de0`(파랑, 라이트 모드 값)에서 `#e2603f`(주황)로 바꾸자 선과 점이 주황으로 바뀜
- 새로고침하자 다시 파랑(`rgb(37, 125, 224)`)으로 돌아옴. 개발자 도구에서 바꾼 값은 임시
- 실제로 바꾸려면 `report.py`의 `.viz-root` CSS 변수와 CLAUDE.md의 색 표를 함께 고쳐야 함

## 3. Console: 오류가 있는가

- 리포트 코드에서 나온 오류는 **없음**
- 확인할 때 임시 웹 서버(127.0.0.1)로 열어서 `favicon.ico`(탭 아이콘) 404가 한 줄 보였는데, 브라우저가 자동으로 탭 아이콘을 찾다가 생긴 것으로 리포트 코드와 관계없음. 직접 열었을 때 이 줄이 보여도 같은 이유

## 4. JavaScript 동작 확인

- 요일별 차트의 월요일 칸에 마우스를 올리자 말풍선에 '월요일: 2건'이 나오고 세로 안내선이 보임

## 직접 해 보기 (F12)

1. 탐색기에서 `C:\vibe\day4\report.html`을 더블클릭해 브라우저로 엽니다.
2. **F12** → **Elements** 탭: 왼쪽 위 화살표 아이콘을 누르고 화면의 숫자, 차트, 표를 눌러 어떤 태그인지 봅니다.
3. Elements에서 `<div class="viz-root">`를 고르고 오른쪽 **Styles**에서 `--series-1` 값을 눌러 다른 색으로 바꿉니다. **F5**로 새로고침하면 원래대로 돌아옵니다. 컴퓨터가 다크 모드면 값이 `#338ced`로 보이고, `@media screen and (prefers-color-scheme: dark)` 아래의 `.viz-root`에서 바꿔야 화면에 반영됩니다.
4. **Console** 탭: 빨간 글씨가 있는지 봅니다.
