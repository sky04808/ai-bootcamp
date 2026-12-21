# 내 규정 관리 (Supabase RLS 실습)

Supabase 로그인과 RLS(행 단위 보안)로 **담당자가 자기 규정만 보고 수정**하는 웹페이지입니다.

## 구성

| 파일 | 설명 |
|---|---|
| `index.html` | 로그인 → 내 규정 목록 → 제목·내용 수정 → 로그아웃 |
| `.mcp.json` | Claude Code에서 쓰는 Supabase MCP 서버 설정 |

## 데이터베이스

- `category`: 규정 분류 (보안규정, 인사규정, 행정규정)
- `data`: 규정 9개. `category_id`로 분류, `user_id`로 담당자(`auth.users`)에 연결
- RLS 정책
  - 조회·수정: `user_id = auth.uid()`인 행만
  - 수정할 때 담당자를 다른 사람으로 바꿀 수 없음
  - 로그인하지 않은 사용자는 접근 불가, 추가·삭제 권한 없음

## 실행

`index.html`을 브라우저로 열고 Supabase Authentication에 등록된 계정으로 로그인합니다.

페이지에 들어 있는 키는 공개용(publishable) 키이고, 데이터 접근은 RLS 정책이 막습니다.
