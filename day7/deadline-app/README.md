# 마감 관리 (AI 추천)

마감 목록에서 오늘 먼저 할 일 3개를 AI가 골라 이유와 함께 강조 표시하는 웹앱입니다.

## 구조

```
브라우저 (public/)  →  서버 함수 (api/recommend.js)  →  Claude API
마감 목록 전송          API 키는 여기서만 읽음             도구를 요청하며 추천
```

| 파일 | 하는 일 |
|---|---|
| `public/` | 화면. 배포하면 이 폴더만 공개됨. 마감은 브라우저 `localStorage`에 저장 |
| `public/deadlines.js` | 정렬, 남은 날 계산 (화면·서버·테스트가 함께 씀) |
| `api/recommend.js` | Vercel 서버리스 함수. 입력 검사, 호출 제한, 실행 기록 |
| `lib/agent.js` | 프롬프트와 도구 정의, AI와 도구를 반복 실행하는 Agent 루프 |
| `lib/validate.js` | 브라우저 요청과 AI 답 검사 |
| `lib/rate-limit.js` | 호출 횟수 제한 |
| `dev-server.js` | 내 컴퓨터 시험용 서버 (배포 안 됨) |

## AI 설계

| 요소 | 내용 |
|---|---|
| 목표 | 오늘 먼저 할 일 3개 고르기 (마감이 3개보다 적으면 전부) |
| 입력 | 오늘 날짜, 남은 마감의 과목·할 일·날짜·분량. **메모는 보내지 않음** |
| 도구 | `get_deadlines`(목록 읽기), `mark_priority`(화면 강조 표시). 삭제·수정 도구는 주지 않음 |
| 완료 조건 | 검사를 통과한 추천 3개. API 호출은 한 번에 최대 6번 |
| 사람의 몫 | 추천은 표시만 함. 완료 체크와 삭제는 사람이 직접 |

- 모델은 `claude-haiku-5-5` (간단한 추천이라 작고 싼 모델), 답 길이는 2,000토큰까지입니다.
- AI가 목록에 없는 id, 중복, 빈 이유를 보내면 코드가 거절하고 이유를 알려 다시 고르게 합니다.
- 같은 날 같은 목록이면 저장해 둔 추천을 다시 보여 주고 API를 부르지 않습니다.
- 도구 호출 기록은 서버 로그와 브라우저 콘솔에 남습니다. 과목과 할 일 내용은 기록하지 않습니다.

## 실행

Node.js 22 이상이 필요하고 설치할 패키지는 없습니다.

1. [Claude Console](https://platform.claude.com/)에서 API 키를 만들고 월 사용 한도를 낮게 정합니다.
2. `.env.example`을 `.env`로 복사하고 키를 넣습니다. (`.env`는 Git에 올라가지 않습니다.)
3. `npm run dev` 실행 후 http://localhost:3000 을 엽니다.

## 테스트

```bash
node --test
```

진짜 API 대신 가짜 응답을 써서 키와 비용이 들지 않습니다.

## 배포 (Vercel)

1. Vercel에서 이 저장소를 가져오고 **Root Directory**를 `day7/deadline-app`으로 정합니다.
2. Settings > Environment Variables에 `ANTHROPIC_API_KEY`를 추가합니다.
3. 배포한 뒤 'AI 추천 받기'를 눌러 추천 3개가 나오는지 확인합니다.
