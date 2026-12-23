#!/usr/bin/env bash
# 비밀값처럼 생긴 문자열을 현재 파일과 Git 기록 전체에서 찾는다.
# 값 자체는 화면에 내보내지 않고 위치(커밋, 파일, 줄 번호)만 보여 준다.
# 사용법: bash .claude/skills/security-check/scan.sh [폴더]
cd "$(git rev-parse --show-toplevel)" || exit 1
target="${1:-.}"

pattern='sk-ant-[A-Za-z0-9_-]{10,}'                                   # Claude API 키
pattern+='|AIza[0-9A-Za-z_-]{30,}'                                    # Google(Gemini) API 키
pattern+='|AQ\.[A-Za-z0-9_-]{30,}'                                    # Google(Gemini) API 키 (새 형식)
pattern+='|sb_secret_[A-Za-z0-9_-]{10,}'                              # Supabase 비밀 키
pattern+='|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}'                 # JWT (예전 Supabase 키)
pattern+='|discord(app)?\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]{20,}' # Discord 웹훅
pattern+='|[0-9]{8,10}:AA[A-Za-z0-9_-]{30,}'                          # 텔레그램 봇 토큰
pattern+='|(gh[pousr]_|github_pat_)[A-Za-z0-9_]{30,}'                 # GitHub 토큰
pattern+='|BEGIN [A-Z ]*PRIVATE KEY'                                  # 개인 키

echo "== 1. 커밋될 수 있는 현재 파일 (.gitignore로 제외된 파일은 빼고) =="
git grep -InE --untracked "$pattern" -- "$target" | cut -d: -f1,2 || true

echo "== 2. Git 기록 전체 ($(git rev-list --all | wc -l)개 커밋) =="
git rev-list --all | while read -r commit; do
  git grep -InE "$pattern" "$commit" -- "$target" 2>/dev/null
done | cut -d: -f1-3 | cut -c1-8,41- | sort -u -t: -k2

echo "== 3. 기록에 올라간 적 있는 .env (.env.example 제외) =="
git log --all --name-only --format= | grep -E '(^|/)\.env' | grep -v '\.env\.example$' | sort -u

echo "== 4. .gitignore로 막히지 않은 .env =="
git ls-files --others --cached --exclude-standard | grep -E '(^|/)\.env' | grep -v '\.env\.example$'
echo "== 끝 (제목 아래가 비어 있으면 찾은 것이 없다는 뜻) =="
