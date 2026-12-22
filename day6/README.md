# 6일차 (12/22): 역할별 Agent와 자동화 커맨드 세트

Claude Code의 Skill, Subagent, Hook, 헤드리스 실행(`claude -p`), GitHub 연동으로 반복 작업을 줄이는 도구를 만들었습니다.

## 폴더

| 폴더 | 내용 |
|---|---|
| [자동화도구/](자동화도구/) | 오늘 만든 Skill·Subagent·Hook·설정의 **복사본** (보관·참고용) |
| [it_news/](it_news/) | `/it-news-report`로 만든 IT 뉴스 브리핑 (텔레그램으로 전송) |
| [설문분류/](설문분류/) | 연습 3: `claude -p`로 설문 응답 30개 분류 (`설문분류/README.md` 참고) |
| [연습4/캡처/](연습4/캡처/) | 연습 4: 5일차 챗봇 문제 재현·수정 캡처 |

> **원본은 저장소 루트의 [`.claude/`](../.claude/)에 있습니다.** Claude Code는 그 위치의 파일만 읽기 때문에, 커맨드나 Hook을 고칠 때는 원본을 고쳐야 합니다. `자동화도구/`는 오늘 결과물을 한곳에서 보기 위한 복사본이라 고쳐도 동작에 반영되지 않습니다. 텔레그램 봇 토큰이 든 `.env`는 복사하지 않았습니다.

## 연습별 정리

### IT 뉴스 브리핑 Skill
- `/it-news-report [주제]`: 오늘의 IT 뉴스를 웹에서 찾아 원문을 확인하고 보고서로 정리한 뒤 텔레그램으로 보냅니다.
- 파일: [`skills/it-news-report/`](자동화도구/skills/it-news-report/) (`send_telegram.py`는 4000자 단위로 나눠 전송)
- 결과: [it_news/2026-12-22.md](it_news/2026-12-22.md)

### 연습 1: Skills와 커스텀 커맨드
| 이름 | 종류 | 하는 일 |
|---|---|---|
| [`/tidy-commit`](자동화도구/skills/tidy-commit/SKILL.md) | 커맨드 | 변경 확인 → 비밀값 걸러내기 → 커밋 계획 제안 → 승인 후 커밋 (push 안 함) |
| [`/weekly-report <날짜>`](자동화도구/skills/weekly-report/SKILL.md) | 커맨드 (`$ARGUMENTS`) | 4일차 주간 리포트를 만들고 핵심 숫자 3개를 원본 CSV와 대조 |
| [`report-style`](자동화도구/skills/report-style/SKILL.md) | 자동 Skill | 보고서 문체·검증 규칙 (결론 먼저, 숫자는 단위와 함께, '급증'은 20% 이상) |

- 실행 결과: `/weekly-report 2026-12-14`로 [4일차 리포트](../day4/report_2026-12-14.html)를 다시 만들고 숫자를 검증했습니다 (2건, 키워드 0건, 지난주 1건 → 2건, 모두 CSV와 일치).

### 연습 2: 역할별 Subagent
| 이름 | 도구 | 하는 일 |
|---|---|---|
| [`code-reviewer`](자동화도구/agents/code-reviewer.md) | Read, Glob, Grep (읽기 전용) | 문제를 우선순위로 최대 5개 보고. 파일은 고치지 않음 |
| [`tester`](자동화도구/agents/tester.md) | Read, Glob, Grep, Bash | 실행해서 통과/실패 표로 보고. 파일 수정·외부 전송 금지 |

- code-reviewer로 [5일차 챗봇](../day5/자기소개/chatbot.js)을 검토하고, 지적 중 두 가지(응답 시간 제한 25초, 오류가 나도 입력창이 잠기지 않게)를 고친 뒤 리뷰와 테스트를 동시에 돌려 확인했습니다.

### 연습 3: Hook과 헤드리스 실행
- **작업 완료 알림 Hook**: 응답이 끝나거나 승인이 필요할 때 Windows 알림을 띄웁니다. [`settings.json`](자동화도구/settings.json), [`hooks/notify.ps1`](자동화도구/hooks/notify.ps1)
- **설문 분류**: [`설문분류/classify.ps1`](설문분류/classify.ps1)이 응답 파일을 하나씩 `claude -p`(도구 없이)로 분류해 `결과.csv`로 모읍니다. 30개 결과: 긍정 12 / 부정 15 / 기타 3 / 실패 0
- push 전 검토에서 나온 문제(알림 명령 주입, 빈 응답 파일, 엑셀 수식 주입)를 고쳤습니다.

### 연습 4: 이슈 → 브랜치 → PR → 리뷰 → 병합
5일차 자기소개 챗봇 피드백 두 개를 이슈로 올리고, 각각 브랜치에서 고쳐 PR로 합쳤습니다. 병합 전에 code-reviewer 리뷰를 PR 댓글로 남겼고, 병합은 직접 했습니다.

| 이슈 | PR | 고친 내용 |
|---|---|---|
| #1 실패하면 입력한 질문이 사라짐 | #3 | 실패하면 보냈던 질문을 입력창에 되돌림 |
| #2 서버가 막히거나 고장 나도 원인과 다른 안내 | #4 | 401·403·429·500별 안내, '인터넷 연결 확인'은 연결 실패일 때만 |

- 고친 파일: [`day5/자기소개/chatbot.js`](../day5/자기소개/chatbot.js) (5일차 웹앱의 일부라 그 자리에 둠)
- 재현·수정 캡처: [연습4/캡처/](연습4/캡처/)

### 선택: GitHub Actions 연결 (별도 비공개 저장소 `skills-agent`)
Skill·Subagent를 따로 모은 비공개 저장소에서 다음을 만들었습니다.
- `main`에 push하면 Claude가 바뀐 Skill·Subagent를 자동 검토하고 커밋 댓글로 결과를 남김
- 이슈나 PR에 `@claude`를 달면 Claude가 답하거나 작업
- **카드뉴스 `/cardnews 주제`**: 자료조사(researcher Subagent) → 핵심 메시지 → 8장 문구 → 팩트체크(fact-checker Subagent) → HTML 디자인 → PNG 저장. 이슈 양식으로 주문하면 Actions가 만들어 PR로 올림 (첫 주문: 2027년 최저임금, 3분 33초)
