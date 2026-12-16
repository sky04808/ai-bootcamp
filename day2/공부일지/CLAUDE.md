# CLAUDE.md — 공부일지 (study-log)

무엇을 공부했고, 무엇을 할 건지, 순공부 시간이 얼마인지 하루 단위로 기록하는 개인용 웹페이지.
상세 요구사항은 `기획서.md`가 기준이다.

## 핵심 요구사항
1. **무엇을 공부했는지** 기록한다 (오늘 한 일 + 과목 태그).
2. **무엇을 할 건지** 기록하고 완료 여부를 체크한다 (앞으로의 계획 체크리스트, 못 한 계획은 다음 날로 이월).
3. **순공부 시간**을 뽀모도로 타이머로 재고, 날짜별로 누적해서 본다.

## 기술 스택과 제약
- HTML + CSS + 바닐라 JavaScript. 프레임워크·빌드 도구·npm 없음.
- 저장은 브라우저 `localStorage` 키 하나(`study-log:v1`). 서버·로그인 없음.
- 백업은 JSON 내보내기/가져오기 (학교 공용 PC라 브라우저 데이터가 지워질 수 있음).
- 외부 라이브러리 없음. 마크다운 렌더러도 `util.js`에 직접 구현.
- `index.html`을 **더블클릭(file://)해도 동작**해야 한다.

## 실행 방법
- `index.html`을 브라우저로 연다. 또는
- `python -m http.server 8000` 실행 후 http://localhost:8000 접속.

## 폴더 구조
```
index.html        화면 골격 (탭 4개: 오늘·기록·통계·설정)
css/style.css     전체 스타일, 라이트/다크 테마 변수, 반응형
js/util.js        KST 날짜, 시간 포맷, DOM 헬퍼, 마크다운 렌더러, 이벤트 버스(SL.bus)
js/store.js       localStorage 읽기/쓰기, 정규화, 병합, JSON·.md 내보내기
js/journal.js     오늘의 일지 화면 (입력·자동 저장·날짜 이동·계획 이월·수동 시간)
js/timer.js       뽀모도로 타이머
js/history.js     기록 목록·달력(잔디)·검색
js/stats.js       통계 (오늘/주/월, 7일 그래프, 태그별, 스트릭, 목표)
js/app.js         초기화, 탭 전환, 설정 화면, 백업 UI, 토스트
data/seed.json    첫 실행 시 넣는 초기 일지 (2026-12-16)
data/seed.js      seed.json과 같은 내용 (file://에서는 fetch가 막혀서 대신 씀)
```

## 코드 규칙
- **ES 모듈 대신 일반 `<script>`** 를 쓴다. Chrome은 file://에서 `type="module"`을 막기 때문에
  "더블클릭 실행" 제약을 우선했다. 각 파일은 IIFE로 감싸고 `window.SL` 이름공간에 붙인다
  (`SL.util`, `SL.store`, `SL.journal`, `SL.timer`, `SL.history`, `SL.stats`, `SL.app`).
  스크립트 로드 순서: seed → util → store → journal → timer → history → stats → app.
- 함수·변수명은 영어, 주석과 화면 문구는 한국어, 들여쓰기 2칸, `'use strict'`.
- 사용자 입력을 innerHTML에 넣지 않는다. `util.el()`로 만들거나 `util.escapeHTML()`을 거친다.
- 파일 사이 통신은 `SL.bus` 이벤트(`entries-changed`, `settings-changed`, `timer-changed`, `saved`, `save-error`, `data-replaced`)로 한다.

## 데이터 규칙
- 날짜 키는 **한국 시간(Asia/Seoul) 기준 `YYYY-MM-DD`**. `util.dateKey()`만 쓴다 (`new Date().toISOString()` 직접 사용 금지).
- 하루 순공부 시간 = 그날 `sessions[].minutes`의 합. 따로 저장하지 않고 계산한다.
- 순공부 시간에는 **집중 구간만** 더한다. 휴식·일시정지는 제외, 중간 종료 시 실제 흐른 시간(1분 미만 버림).
- 자정을 넘긴 집중 구간은 **시작한 날짜**에 기록한다.
- `session.source`는 `"timer"` 또는 `"manual"`. 타이머로 끝까지 채운 구간은 `full: true` (토마토 개수).
- 타이머는 `setInterval` 횟수가 아니라 `startedAt`과의 차이로 계산한다. 상태(`state.timer`)는 저장되어 새로고침해도 이어진다.
  `timer.phase`는 `focus | short | long`, `running`으로 진행 여부를 구분한다.
- 내용이 하나도 없는 일지는 저장하지 않는다(자동 삭제).
- 구조를 바꾸면 `version`을 올리고 `store.normalize()`에 변환을 추가한다.
- `data/seed.json`을 고치면 `data/seed.js`도 다시 만든다:
  `python -c "import json;d=json.load(open('data/seed.json',encoding='utf-8'));open('data/seed.js','w',encoding='utf-8').write('window.STUDY_LOG_SEED = '+json.dumps(d,ensure_ascii=False,indent=2)+';\n')"`

## 커밋 메시지 규칙
`feat:` 기능, `fix:` 버그, `docs:` 문서, `style:` 화면·스타일 + 한국어 설명.
예: `feat: 뽀모도로 타이머 추가`

## 하지 말 것
- 프레임워크·빌드 도구·npm 패키지 추가.
- 토큰·비밀번호·개인정보를 코드나 저장소에 넣기.
- 공용 PC에서 git 인증 정보를 영구 저장하기, `git config --global` 사용 (`--local`만).
