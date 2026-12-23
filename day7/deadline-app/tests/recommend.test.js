// AI 추천 테스트. 진짜 Gemini API 대신 미리 정한 답을 돌려주는 가짜 fetch를 써서 키와 비용이 들지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { recommend } from '../lib/agent.js';
import { cleanDeadlines, pickProblem } from '../lib/validate.js';
import { createRateLimiter } from '../lib/rate-limit.js';

const deadline = (id, extra = {}) =>
  ({ id, subject: `과목${id}`, title: `할 일${id}`, due: '2026-12-24', size: '보통', ...extra });
const four = [1, 2, 3, 4].map((id) => deadline(id));

let callNumber = 0;
const use = (name, args = {}) => ({ functionCall: { id: `call_${callNumber += 1}`, name, args }, thoughtSignature: `sig_${callNumber}` });
const mark = (id, reason = '내일 마감이에요.') => use('mark_priority', { id, reason });
const answerOf = (parts, finishReason = 'STOP') => ({ candidates: [{ content: { role: 'model', parts }, finishReason }] });
const tools = (...parts) => answerOf(parts);
const end = (text = '끝') => answerOf(text ? [{ text }] : []);

/** answers를 차례로 돌려주는 가짜 Gemini로 추천을 실행한다 */
async function run(answers, deadlines = four) {
  const requests = [];
  const logs = [];
  const fetchFn = async (url, options) => {
    requests.push(JSON.parse(options.body));
    const answer = answers.shift() ?? end();
    return answer instanceof Response ? answer : Response.json(answer);
  };
  const result = recommend({ deadlines, today: '2026-12-23', apiKey: 'test', log: (t) => logs.push(t), fetchFn });
  const outcome = await result.then((picks) => ({ picks }), (error) => ({ error }));
  return { ...outcome, requests, logs };
}
const ids = (picks) => picks.map((p) => p.id);

test('추천은 3개이고 id는 모두 목록 안에 있다', async () => {
  const { picks } = await run([tools(use('get_deadlines')), tools(mark(3), mark(1), mark(2))]);
  assert.deepEqual(ids(picks), [3, 1, 2]);
  assert.ok(picks.every((p) => four.some((d) => d.id === p.id) && p.reason));
});

test('목록에 없는 id는 거절하고 AI가 다시 고르게 한다', async () => {
  const { picks, requests } = await run([tools(mark(99), mark(1), mark(2)), tools(mark(3))]);
  assert.deepEqual(ids(picks), [1, 2, 3]);
  const results = requests[1].contents.at(-1).parts.map((p) => p.functionResponse);
  assert.equal(typeof results[0].response.error, 'string');
  assert.equal(results.length, 3, '도구 요청마다 결과를 하나씩 돌려줘야 한다');
});

test('같은 항목을 두 번 고르거나 4개를 골라도 추천은 겹치지 않는 3개다', async () => {
  const { picks } = await run([tools(mark(1), mark(1), mark(2), mark(3), mark(4))]);
  assert.deepEqual(ids(picks), [1, 2, 3]);
});

test('마감이 2개뿐이면 2개만 추천한다', async () => {
  const { picks } = await run([tools(mark(1), mark(2))], four.slice(0, 2));
  assert.deepEqual(ids(picks), [1, 2]);
});

test('덜 고르고 끝내면 한 번 더 요청한다', async () => {
  const { picks, requests } = await run([tools(mark(1)), end(), tools(mark(2), mark(3))]);
  assert.deepEqual(ids(picks), [1, 2, 3]);
  assert.match(requests[2].contents.at(-1).parts[0].text, /2개가 부족/);
});

test('AI가 빈 답으로 끝내도 빈 메시지를 다시 보내지 않는다', async () => {
  const { picks, requests } = await run([tools(mark(1)), end(''), tools(mark(2), mark(3))]);
  assert.equal(picks.length, 3);
  assert.ok(requests[2].contents.every((c) => c.parts.length > 0));
});

test('추천을 하나도 못 받거나 API가 실패하면 오류가 된다', async () => {
  assert.match((await run([end(), end()])).error.message, /비어 있음/);
  const failed = await run([Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 })]);
  assert.match(failed.error.message, /503 UNAVAILABLE/);
});

test('답이 중간에 잘리면(MAX_TOKENS) 그 도구 요청은 실행하지 않는다', async () => {
  const { error } = await run([answerOf([mark(1)], 'MAX_TOKENS')]);
  assert.match(error.message, /비어 있음/);
});

test('AI의 답은 고치지 않고(thoughtSignature 포함) 다시 보내고, 결과에는 같은 id를 붙인다', async () => {
  const first = tools(use('get_deadlines'), mark(1));
  const { requests } = await run([first, tools(mark(2), mark(3))]);
  const [, model, results] = requests[1].contents;
  assert.deepEqual(model, first.candidates[0].content);
  assert.deepEqual(results.parts.map((p) => p.functionResponse.id), model.parts.map((p) => p.functionCall.id));
});

test('질문이 차단되어 답이 없으면 이유가 담긴 오류가 된다', async () => {
  const { error } = await run([{ promptFeedback: { blockReason: 'SAFETY' } }]);
  assert.match(error.message, /SAFETY/);
});

test('AI가 계속 엉뚱한 답을 해도 호출은 6번에서 멈춘다', async () => {
  const { requests } = await run(Array.from({ length: 20 }, () => tools(mark(99))));
  assert.equal(requests.length, 6);
});

test('실행 기록에 과목과 할 일 내용이 남지 않는다', async () => {
  const { logs } = await run([tools(use('get_deadlines')), tools(mark(1), mark(2), mark(3))]);
  assert.ok(logs.some((l) => l.includes('get_deadlines')));
  assert.doesNotMatch(logs.join('\n'), /과목|할 일/);
});

test('AI 응답 검사: 형식이 틀리면 이유를 돌려준다', () => {
  assert.equal(pickProblem({ id: 1, reason: '내일 마감' }, four, []), null);
  for (const bad of [null, {}, { id: '1', reason: 'x' }, { id: 1 }, { id: 1, reason: ' ' }, { id: 1, reason: '가'.repeat(101) }]) {
    assert.equal(typeof pickProblem(bad, four, []), 'string');
  }
});

test('요청 검사: 메모처럼 필요 없는 칸은 AI에 보내기 전에 버린다', () => {
  const { deadlines } = cleanDeadlines([deadline(1, { memo: '비밀 메모', done: false })]);
  assert.deepEqual(Object.keys(deadlines[0]), ['id', 'subject', 'title', 'due', 'size']);
});

test('요청 검사: 잘못된 목록은 거절한다', () => {
  const bad = [
    undefined, 'x', [], [null], [deadline(1, { due: '2026-02-30' })], [deadline(1, { title: '가'.repeat(61) })],
    [deadline(1), deadline(1)], Array.from({ length: 51 }, (_, i) => deadline(i + 1)),
  ];
  for (const input of bad) assert.equal(typeof cleanDeadlines(input).error, 'string');
});

test('호출 제한: 1분에 5번까지, 1분 뒤 다시 가능, 다른 사람과는 따로 센다', () => {
  const allow = createRateLimiter();
  for (let i = 0; i < 5; i += 1) assert.equal(allow('a', i), true);
  assert.equal(allow('a', 10), false);
  assert.equal(allow('b', 10), true);
  assert.equal(allow('a', 60_010), true);
});
