import test from 'node:test';
import assert from 'node:assert/strict';
import { loadExperiences, parseExperience } from '../lib/experience.js';

const card = `# 앱
- 상태: 승인 2026-12-23
- 출처: https://example.com
- 형태: 1인
- 내 역할: 전체
- 기술: Python

## A1. 첫 경험
- 문제: 느림
- 한 일: 빠르게 고침
- 결과:
`;

test('프로젝트 정보는 0번, 경험은 적힌 번호로 읽는다', () => {
  const { project, approved, cards, problems } = parseExperience(card);
  assert.deepEqual([project, approved, problems], ['앱', true, []]);
  assert.deepEqual(cards.map((c) => c.id), ['A0', 'A1']);
  assert.match(cards[0].text, /기술: Python/);
});

test('비어 있는 결과는 AI에게 보이지 않고 채울 칸으로 알려 준다', () => {
  const { cards, blanks } = parseExperience(card);
  assert.doesNotMatch(cards[1].text, /결과/);
  assert.ok(blanks.some((b) => b.startsWith('A1') && b.includes('결과')));
});

test('윈도우 줄바꿈이어도 똑같이 읽는다', () => {
  assert.deepEqual(parseExperience(card.replaceAll('\n', '\r\n')), parseExperience(card));
});

test('한 일이 비거나 형식이 틀리면 문제로 알려 준다', () => {
  assert.equal(parseExperience(card.replace('빠르게 고침', '')).problems.length, 1);
  assert.equal(parseExperience(`${card}그냥 쓴 줄`).problems.length, 1);
  assert.equal(parseExperience('내용 없음').cards.length, 0);
});

test('저장소의 경험 카드는 형식에 맞고, 초안은 따로 요청할 때만 쓴다', async () => {
  const folder = new URL('../experience/', import.meta.url);
  const all = await loadExperiences(folder, { includeDraft: true });
  assert.deepEqual(all.problems, []);
  const approvedOnly = await loadExperiences(folder);
  assert.equal(approvedOnly.cards.length === all.cards.length, all.drafts.length === 0);
});
