# 7일차 (12/23): AI 기능 탑재, 테스트, 보안 점검

| 연습 | 결과물 |
|---|---|
| 1. AI 추천과 도구 활용 | [deadline-app/](deadline-app/): 마감 관리 웹앱 + 서버리스 함수. AI(Gemini)가 `get_deadlines`, `mark_priority` 도구로 먼저 할 일 3개를 추천. [배포된 앱](https://deadline-app-six.vercel.app) |
| 2. 테스트와 버그 수정 | [deadline-app/tests/](deadline-app/tests/): `node --test`로 30개. 테스트와 리뷰로 찾은 버그 3개 수정 |
| 3. 보안 점검 | [보안점검.md](보안점검.md), [`/security-check`](../.claude/skills/security-check/SKILL.md) 커맨드 |
| 4. 최종 프로젝트 기획서 | [PROJECT.md](../day8/job-agent/PROJECT.md): 내 프로젝트와 채용공고를 비교해 부족한 점과 자기소개서 초안을 만드는 Agent |

5일차에 마감 관리 앱을 만들지 않아서 이번에 새로 만들었습니다. 실행과 배포 방법은 [deadline-app/README.md](deadline-app/README.md)에 있습니다.

## 고친 버그
1. AI가 빈 답으로 끝내면 빈 메시지를 API에 다시 보냄 (테스트에서 발견)
2. 추천을 고르는 중에 API가 실패하면 이미 고른 것까지 버림 (code-reviewer와 tester가 발견)
3. JSON이 아닌 요청도 받아서 다른 사이트가 내 컴퓨터의 시험 서버를 부를 수 있음 (code-reviewer가 발견)
