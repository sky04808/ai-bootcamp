# AI 부트캠프 실습

날마다 한 실습을 날짜별 폴더에 올립니다.

| 폴더 | 내용 |
|---|---|
| [day1](day1/) | 1일차 (12/15): [간단한 계산기](day1/간단한_계산기/) (사칙연산, 계산 기록), [자기소개](day1/자기소개/) (프로젝트 소개 페이지 포함) |
| [day2](day2/) | 2일차 (12/16): [공학용 계산기](day2/공학용_계산기/) (함수, 진법 변환, 그래프), [공부일지](day2/공부일지/) (일지, 뽀모도로 타이머, 기록·통계, `day2/공부일지/README.md` 참고), [Git 연습](day2/git연습/) (커밋, 브랜치, Pull Request 실습) |
| [day3](day3/) | 3일차 (12/17): 파일 정리, 신청서 취합, 수료증 일괄 생성, PDF 처리, 업무 자동화 메뉴 (`day3/README.md` 참고) |
| [day4](day4/) | 4일차 (12/18): 학사공지 수집, 주간 리포트(차트·검색·인쇄용 디자인), Discord 초안 알림과 승인 후 공유, 실패 알림, Playwright MCP, 미니페이지 HTML·CSS·JavaScript (`day4/README.md` 참고) |
| [day5](day5/) | 5일차 (12/21): [자기소개](day5/자기소개/)에 RAG 챗봇 추가. 오른쪽 아래 '물어보기'로 방문자가 로그인 없이 질문하면, Supabase Edge Function(`ask-profile`)이 자기소개 자료를 Gemini 임베딩으로 찾아 그 내용만 근거로 답함. 질문 길이·하루 횟수 제한. DB 실습용이라 지금은 서버 함수를 비공개로 막아 둠 / [DB](day5/DB/): Supabase 테이블·로그인·RLS로 담당자별 규정 조회·수정, 규정 임베딩과 회사규정 챗봇 (`day5/DB/README.md` 참고) |
| [day6](day6/) | 6일차 (12/22): Claude Code 자동화 세트 (아래 '자동화 도구', `day6/README.md` 참고). [IT 뉴스 브리핑](day6/it_news/) 텔레그램 전송, [설문 분류](day6/설문분류/) (`claude -p`로 응답 30개를 긍정·부정·기타로 분류해 CSV로 모으기), 연습 4: 5일차 [자기소개 챗봇](day5/자기소개/) 피드백을 이슈로 등록하고 브랜치에서 고침 — #1 실패하면 질문을 입력창에 되돌림(PR #3), #2 서버가 막히거나 고장 나면 원인에 맞는 안내(PR #4). 둘 다 code-reviewer 리뷰 후 병합 ([재현·수정 캡처](day6/연습4/캡처/)) |
| [day7](day7/) | 7일차 (12/23): [마감 관리](day7/deadline-app/) 앱에 Gemini API로 'AI 추천' 추가 (Vercel 서버리스 함수로 키 보호, 도구 연계), `node --test` 자동 테스트, [보안 점검](day7/보안점검.md) (`day7/README.md` 참고) |
| [day8](day8/job-agent/) | 최종 프로젝트 (12/23 ~ 24): [채용공고 맞춤 분석 Agent](day8/job-agent/). 내 프로젝트와 채용공고를 비교해 조건별 근거, 부족한 점, 자기소개서 초안을 만듦 (`day8/job-agent/README.md` 참고) |
| [day9](day9/회고.md) | 8일차 (12/24): [8일 회고](day9/회고.md). 날마다 한 일과 결과물, 계속할 것(단계마다 커밋, 만든 뒤 검토), 아쉬운 것(뒤늦은 `.gitignore`, 만든 뒤에 바꾼 AI API와 화면), 시도할 것(비용과 성능을 먼저 비교, 기능마다 직접 써 보기)을 정리함 |
| [day10](day10/) | 12/28: [대구 실시간 관제](day10/모니터링%20시스템/) (대기질·교통·날씨·CCTV를 3D 지도에서 보는 관제 시스템), [3D 선글라스 쇼케이스](day10/product-showcase/), [하루결](day10/harugyeol/) (루틴·스터디 플래너). 3D 모델 압축과 조작, 디자인 지침 쓰기, API 키 보호와 호출 한도, 지도 자료 합치기, 속도 높이기를 배움 (`day10/README.md` 참고) |
| [day11](final/) | 11일차 (12/29): 최종 프로젝트 [되감기](final/acc_rewind/) 시작. 실제 추돌과 충돌할 뻔한 기록 7건에 직접 만든 ACC를 넣어, 실제 운전과 ACC 운전을 3D 두 화면으로 비교하는 시뮬레이션. 기획서 작성, 100-Car 기록 전처리, ACC 시뮬레이션, 3D 두 화면 동시 재생, 목표 간격과 넘겨받는 시점 조절, 거리 그래프, 계산식 직접 고치기(Web Worker, 1초 제한)까지 만들고 배포 ([사이트](https://ai-bootcamp-roan.vercel.app/), `final/README.md` 참고) |
| [day12](final/) | 12일차 (12/30): [되감기](final/acc_rewind/)에 미션 5개와 자유 시험 추가 (목표의 조건마다 지금 값과 달성 여부 표시, 두 번 해 보고 못 풀면 힌트). 충돌을 피했어도 2m보다 가까이 다가가면 "아슬아슬하게 피함"으로 구분. 처음 계산식의 숫자에 이름(정지간격, 거리반응, 속도반응)을 붙임. 첫 화면은 자유 시험으로 두고 "미션 해 보기" 칸을 눌러 미션으로 들어가게 함. 계산식 편집 칸은 화면이 1600px 이상이면 오른쪽, 좁으면 아래에 뜨게 함. 폴더 이름을 `day11/pedal_showcase`에서 `final/acc_rewind`로 변경. 기획서의 완료 확인표 11개를 배포 사이트에서 점검해 모두 통과. 내가 쓰려고 만든 도구라는 점을 기획서에 밝히고, 다른 학생 대상 체험은 하지 않기로 함. 최종 프로젝트는 1/6 발표까지 `final/` 한 폴더에서 이어 감 |

## 공통 규칙
- 이름·연락처가 들어 있는 명단, 발급대장, 결과물(`output/`)은 올리지 않습니다 (`.gitignore`).
- 웹훅 주소 같은 비밀 정보(`.env`), 강의 배포 자료, KRX에서 받은 원본 CSV와 학교 공지 첨부 원본은 올리지 않습니다.
- Gemini API 키와 Supabase service_role 키는 Supabase 서버의 비밀값으로만 두고 올리지 않습니다. 페이지에 들어 있는 Supabase publishable 키는 원래 공개용입니다.

## 자동화 도구 (6일차)

Claude Code에서 반복 작업을 줄이려고 만든 도구 모음입니다. 설정은 모두 `.claude/` 아래에 있습니다.

| 이름 | 종류 | 하는 일 | 쓰는 법 |
|---|---|---|---|
| `tidy-commit` | Skill (커맨드) | 변경 확인 → 비밀값 걸러내기 → 커밋 계획 제안 → 승인 후 커밋 (push 안 함) | `/tidy-commit` |
| `weekly-report` | Skill (커맨드) | 4일차 주간 리포트를 만들고 핵심 숫자 3개를 원본 CSV와 대조해 검증 | `/weekly-report 2026-12-14` |
| `it-news-report` | Skill (커맨드) | 오늘의 IT 뉴스를 찾아 보고서로 정리하고 텔레그램으로 전송 | `/it-news-report [주제]` |
| `security-check` | Skill (커맨드) | 코드와 Git 기록의 비밀값, 개인정보, 프롬프트 인젝션, 비용 제한을 점검해 위험도 표로 보고 (고치지 않음, 7일차) | `/security-check day7/deadline-app` |
| `report-style` | Skill (자동) | 보고서 문체·검증 규칙 (결론 먼저, 숫자는 단위와 함께, '급증'은 20% 이상일 때만) | 보고서를 쓸 때 자동 적용 |
| `code-reviewer` | Subagent | 읽기 전용(Read·Glob·Grep) 코드 리뷰. 문제를 우선순위로 최대 5개 보고 | "code-reviewer로 ○○ 검토해줘" |
| `tester` | Subagent | 기능을 실행해 통과/실패 표로 보고. 파일 수정·외부 전송 금지 | "tester로 ○○ 확인해줘" |
| 작업 완료 알림 | Hook | 응답이 끝나거나 승인이 필요할 때 Windows 알림 (`.claude/settings.json`, `.claude/hooks/notify.ps1`) | 자동 |
| 설문 분류 | 헤드리스 (`claude -p`) | 응답 파일을 하나씩 분류·요약해 `결과.csv`로 모으기 (도구 없이 실행) | `day6/설문분류/README.md` 참고 |
| 이슈 → PR | GitHub 연동 | 할 일은 이슈로, 수정은 브랜치에서, 합치기는 PR로. 병합 전에 code-reviewer 리뷰, 병합은 사람이 | 이슈 #1 → PR #3, 이슈 #2 → PR #4 |

- 부작용이 있는 커맨드(커밋, 파일 생성, 메시지 전송)는 `disable-model-invocation: true`로 직접 부를 때만 실행됩니다.
- 텔레그램 봇 토큰은 `.claude/skills/it-news-report/.env`에만 두고 올리지 않습니다.
- (선택) GitHub Actions 연결: Skill·Subagent는 별도 비공개 저장소에도 모아 두었습니다. 그 저장소에서는 `main`에 push하면 Claude가 Skill·Subagent를 자동 검토하고, 이슈에 `@claude`로 일을 맡기거나 이슈 양식으로 카드뉴스를 주문하면 Actions가 만들어 PR로 올립니다.
