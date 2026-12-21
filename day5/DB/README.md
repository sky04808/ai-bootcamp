# 내 규정 관리 (Supabase RLS 실습)

Supabase 로그인과 RLS(행 단위 보안)로 **담당자가 자기 규정만 보고 수정**하는 웹페이지입니다.

## 구성

| 파일 | 설명 |
|---|---|
| `index.html` | 로그인 → 내 규정 목록 → 제목·내용 수정 → 로그아웃 (저장하면 임베딩 자동 갱신) |
| `chat.html` | 회사규정 챗봇. 로그인한 직원은 전체 규정에 대해 질문 가능 |
| `supabase/functions/ask-regulations/index.ts` | 챗봇 Edge Function (질문 임베딩 → 비슷한 규정 검색 → Gemini 답변) |
| `.mcp.json` | Claude Code에서 쓰는 Supabase MCP 서버 설정 |
| `supabase/functions/embed-data/index.ts` | 규정을 Gemini로 임베딩해 저장하는 Edge Function |

## 데이터베이스

- `category`: 규정 분류 (보안규정, 인사규정, 행정규정)
- `data`: 규정 9개. `category_id`로 분류, `user_id`로 담당자(`auth.users`)에 연결
- RLS 정책
  - 조회·수정: `user_id = auth.uid()`인 행만
  - 수정할 때 담당자를 다른 사람으로 바꿀 수 없음
  - 로그인하지 않은 사용자는 접근 불가, 추가·삭제 권한 없음

## 임베딩 (Gemini)

- `data.embedding`: `vector(768)` (pgvector). 모델 `gemini-embedding-2`, 입력 형식 `title: 제목 | text: 내용`
- Edge Function `embed-data`가 임베딩이 비어 있는 규정만 골라 한 번에 임베딩해 저장
- 담당자가 제목·내용을 고치면 트리거가 그 규정의 임베딩을 비움 → 함수를 다시 실행하면 그 규정만 새로 임베딩
- 담당자(`authenticated`)는 `title`, `content`만 수정 가능, 임베딩은 함수(`service_role`)만 저장
- 필요한 비밀값: `GEMINI_API_KEY` (Supabase 대시보드 > Edge Functions > Secrets)

```bash
curl -X POST https://<프로젝트>.supabase.co/functions/v1/embed-data -H "Authorization: Bearer <anon 키>"
```

## 챗봇 (RAG)

> DB 실습용이라 지금은 Supabase의 `ask-regulations`, `embed-data` 함수를 비공개 안내(503)만 돌려주는 코드로 바꿔 막아 두었습니다. 다시 쓰려면 이 저장소의 함수 코드를 다시 배포하면 됩니다.

1. 질문을 `gemini-embedding-2`로 임베딩 (이어지는 질문은 직전 질문과 함께)
2. DB 함수 `match_regulations`로 코사인 유사도가 높은 규정 4개 검색 (서버 함수만 실행 가능)
3. `gemini-3.5-flash-lite`가 찾은 규정만 근거로 답변, 규정에 없으면 "찾을 수 없습니다"
- 로그인한 사용자만 사용 가능 (anon 키만으로는 401)
- 하루 질문 수 제한: 한 사람당 30회, 전체 100회 (`chat_usage` 테이블에 사용자 id 해시로 기록, 넘으면 429)
- 화면에는 유사도 0.66 이상인 규정만 근거로 표시

## 실행

`index.html`을 브라우저로 열고 Supabase Authentication에 등록된 계정으로 로그인합니다.

페이지에 들어 있는 키는 공개용(publishable) 키이고, 데이터 접근은 RLS 정책이 막습니다.
