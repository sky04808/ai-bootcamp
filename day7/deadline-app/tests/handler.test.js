// 서버 함수(api/recommend.js) 테스트와, 리뷰에서 찾은 버그의 재현 테스트
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/recommend.js';

const deadlines = [1, 2, 3].map((id) => ({ id, subject: '과목', title: '할 일', due: '2026-12-24', size: '보통' }));
const mark = (id) => ({ functionCall: { id: `call_${id}`, name: 'mark_priority', args: { id, reason: '내일 마감이에요.' } } });
const reply = (...parts) => Response.json({ candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }] });

let sent;     // Gemini API로 보낸 요청들
let person = 0;
beforeEach((t) => {
  sent = [];
  process.env.GEMINI_API_KEY = 'test-key';
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
});

/** answers를 차례로 돌려주는 가짜 Gemini를 붙이고 서버 함수를 한 번 부른다 */
async function call(t, { method = 'POST', body = { deadlines }, type = 'application/json', ip = `ip-${person += 1}`, answers = [] } = {}) {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    sent.push(options);
    return answers.shift() ?? Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 });
  });
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await handler({ method, body, headers: { 'x-real-ip': ip, 'content-type': type } }, res);
  return res;
}
const threePicks = () => reply(mark(1), mark(2), mark(3));

test('정상 요청이면 추천 3개를 돌려주고, 키는 응답에 넣지 않는다', async (t) => {
  const res = await call(t, { answers: [threePicks()] });
  assert.equal(res.code, 200);
  assert.equal(res.data.picks.length, 3);
  assert.equal(sent[0].headers['x-goog-api-key'], 'test-key');
  assert.doesNotMatch(JSON.stringify(res.data), /test-key/);
});

test('잘못된 요청은 Gemini API를 부르지 않고 거절한다', async (t) => {
  assert.equal((await call(t, { method: 'GET' })).code, 405);
  assert.equal((await call(t, { body: null })).code, 400);
  assert.equal((await call(t, { body: { deadlines: [] } })).code, 400);
  assert.equal(sent.length, 0);
});

test('API가 실패하면 안내 문구를 보내고 자세한 원인은 숨긴다', async (t) => {
  const res = await call(t);
  assert.equal(res.code, 502);
  assert.match(res.data.error, /추천을 만들지 못했어요/);
  assert.doesNotMatch(JSON.stringify(res.data), /503|UNAVAILABLE/);
});

test('같은 사람이 1분에 6번째 부르면 막는다', async (t) => {
  for (let i = 0; i < 5; i += 1) assert.equal((await call(t, { ip: 'same', answers: [threePicks()] })).code, 200);
  assert.equal((await call(t, { ip: 'same', answers: [threePicks()] })).code, 429);
});

test('[버그 재현] 2개를 고른 뒤 API가 실패하면 고른 2개는 돌려준다', async (t) => {
  const res = await call(t, { answers: [reply(mark(1), mark(2))] });
  assert.equal(res.code, 200);
  assert.deepEqual(res.data.picks.map((p) => p.id), [1, 2]);
});

test('[버그 재현] JSON이 아닌 요청은 거절한다 (다른 사이트가 폼으로 부르는 것 방지)', async (t) => {
  const res = await call(t, { type: 'text/plain', answers: [threePicks()] });
  assert.equal(res.code, 415);
  assert.equal(sent.length, 0);
});
