// 진짜 Gemini 대신 미리 정한 답을 돌려주는 가짜 fetch를 써서 키와 비용이 들지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgePosting } from '../lib/agent.js';
import { readAnswer, safeEnv } from '../lib/claude.js';
import { callGemini } from '../lib/gemini.js';
import { classify, decideStatus, hasQuote, realEvidence } from '../lib/judge.js';

const cards = [
  { id: 'A0', project: '앱', source: '', title: '프로젝트 정보', text: '프로젝트 정보\n기술: Python, JavaScript' },
  { id: 'A1', project: '앱', source: '', title: '배포', text: '배포\n한 일: Docker로 서버를 배포함' },
];
const posting = '자격 요건\n- Python 개발 경험\n- React 개발 경험\n우대 사항\n- Docker 경험';
const use = (name, args = {}) => ({ functionCall: { id: name, name, args }, thoughtSignature: 'sig' });
const part = (need, match, card, quote) => ({ need, match, evidence: card ? [{ card, quote }] : [] });
const check = (requirement, parts, extra = {}) =>
  use('check_requirement', { requirement, kind: '필수', personal: false, parts, reason: '이유', ...extra });
const python = check('Python 개발 경험', [part('Python', '직접', 'A0', 'Python')]);
const fake = check('Python 개발 경험', [part('Python', '직접', 'A1', 'Python')]);
const none = [part('React', '없음')];
const finish = use('finish_posting');

const read = use('get_experiences');

/** 카드를 읽은 뒤 turns를 차례로 답하는 가짜 Gemini로 판단을 실행한다 */
async function run(turns, options = {}) {
  const { readFirst = true, ...rest } = options;
  if (readFirst) turns.unshift([read]);
  const requests = [];
  const fetchFn = async (url, { body }) => {
    requests.push(JSON.parse(body));
    const turn = turns.shift() ?? [];
    if (turn instanceof Response) return turn;
    const { parts, finishReason } = Array.isArray(turn) ? { parts: turn, finishReason: 'STOP' } : turn;
    return Response.json({ candidates: [{ content: { role: 'model', parts }, finishReason }] });
  };
  const result = await judgePosting({ posting, cards, engine: 'gemini', apiKey: 'test', fetchFn, ...rest });
  return { ...result, requests };
}
const replies = (request) => request.contents.at(-1).parts.map((p) => p.functionResponse.response);

test('조건마다 판단과 근거를 기록하고 공고를 분류한다', async () => {
  const result = await run([[python, check('React 개발 경험', none), finish]]);
  assert.equal(result.verdict, '준비 필요');
  assert.deepEqual(result.requirements.map((r) => r.status), ['충족', '부족']);
  assert.equal(result.requirements[0].parts[0].evidence[0].card, 'A0');
});

test('카드에 없는 근거는 한 번 다시 묻고, 또 틀리면 확인 필요로 바꾼다', async () => {
  const result = await run([[fake, finish], [fake, finish]]);
  assert.ok(replies(result.requests[2]).every((r) => r.error), '첫 시도는 기록도 마치기도 거절해야 한다');
  assert.equal(result.requirements[0].status, '확인 필요');
  assert.equal(result.verdict, '확인 후 지원');
});

test('카드를 읽기 전이나 읽는 것과 동시에 한 판단은 받지 않는다', async () => {
  const early = check('Python 개발 경험', none);
  const result = await run([[early], [read, early], [python, finish]], { readFirst: false });
  assert.deepEqual(result.requirements.map((r) => r.status), ['충족']);
});

test('다시 물었을 때 근거를 바로 대면 충족으로 기록한다', async () => {
  const result = await run([[fake], [python, finish]]);
  assert.equal(result.requirements[0].status, '충족');
});

test('요소가 하나도 없는 입력은 거절하고, 개인 조건은 항상 확인 필요다', async () => {
  const personal = check('React 개발 경험', none, { personal: true });
  const result = await run([[check('Python 개발 경험', []), personal, finish]]);
  assert.deepEqual(result.requirements.map((r) => r.status), ['확인 필요']);
});

test('판단 규칙: 모두 직접이면 충족, 모두 없으면 부족, 섞이면 확인 필요', () => {
  const status = (...matches) => decideStatus(false, matches.map((match) => ({ match })));
  assert.deepEqual([status('직접', '직접'), status('직접', '없음'), status('관련'), status('없음', '없음')],
    ['충족', '확인 필요', '확인 필요', '부족']);
});

test('판단 규칙: 요구한 기술이 없으면 다른 요소가 맞아도 부족이다', () => {
  const server = { match: '직접' };
  assert.equal(decideStatus(false, [{ match: '없음', tech: true }, server]), '부족');
  assert.equal(decideStatus(false, [{ match: '관련', tech: true }, server]), '확인 필요');
  assert.equal(decideStatus(true, [{ match: '없음', tech: true }]), '부족', '경력 햇수를 묻기 전에 기술부터 없다');
});

test('공고에 없는 조건과 이미 기록한 조건은 거절한다', async () => {
  const result = await run([[check('Java 개발 경험', none), python, check('- Python 개발 경험', none)], [finish]]);
  assert.equal(result.requirements.length, 1);
  assert.deepEqual(replies(result.requests[2]).map((r) => Boolean(r.error)), [true, false, true]);
});

test('중간에 끊기면 분류를 정하지 않는다', async () => {
  const cut = await run([[python], { parts: [finish], finishReason: 'MAX_TOKENS' }]);
  assert.deepEqual([cut.complete, cut.verdict, cut.requirements.length], [false, null, 1]);
  const silent = await run([[python], [], []]);
  assert.equal(silent.verdict, null);
});

test('조건을 하나도 기록하지 않으면 마칠 수 없고, 반복은 12번에서 멈춘다', async () => {
  const result = await run(Array.from({ length: 20 }, () => [finish]));
  assert.equal(result.complete, false);
  assert.equal(result.requests.length, 12);
});

test('빈 공고, 너무 긴 공고, 카드 없음은 API를 부르기 전에 막는다', async () => {
  for (const bad of [{ posting: '  ' }, { posting: 'a'.repeat(20001) }, { cards: [] }]) {
    await assert.rejects(run([], bad));
  }
});

test('API 오류는 상태 코드와 함께 알린다', async () => {
  await assert.rejects(run([Response.json({ error: { status: 'INVALID_ARGUMENT' } }, { status: 400 })]), { status: 400 });
});

test('서버가 바쁘거나(503) 한도를 넘으면(429) 두 번까지 다시 부른다', async () => {
  const busy = () => Response.json({}, { status: 503 });
  const call = (answers) => callGemini({ contents: [], tools: [], apiKey: 'test', waitMs: 0, fetchFn: async () => answers.shift() });
  const ok = Response.json({ candidates: [{ content: { parts: [] }, finishReason: 'STOP' }] });
  assert.equal((await call([busy(), ok])).finishReason, 'STOP');
  await assert.rejects(call([busy(), busy(), busy(), ok]), { status: 503 });
  const limited = () => Response.json({}, { status: 429 });
  await assert.rejects(call([limited(), limited(), limited(), ok]), { status: 429 });
});

test('분류 규칙: 우대 조건은 분류를 낮추지 않고, 필수 조건이 없으면 추천하지 않는다', () => {
  const r = (kind, status) => ({ kind, status });
  assert.equal(classify([r('필수', '충족'), r('우대', '부족')]), '지원 추천');
  assert.equal(classify([r('필수', '충족'), r('필수', '확인 필요')]), '확인 후 지원');
  assert.equal(classify([r('필수', '확인 필요'), r('필수', '부족')]), '준비 필요');
  assert.equal(classify([r('우대', '충족')]), '확인 후 지원');
});

test('근거는 같은 번호 카드에 그대로 있을 때만 인정한다', () => {
  assert.equal(hasQuote('서버를\n  배포함', '서버를 배포함'), true);
  assert.equal(hasQuote('서버를 배포함', ' '), false);
  assert.equal(hasQuote('서버를 \u200b배포함', '서버를 배포함'), true);
  assert.equal(realEvidence([{ card: 'A1', quote: 'Docker로 서버를 배포함' }], cards).length, 1);
  assert.equal(realEvidence([{ card: 'A0', quote: 'Docker로 서버를 배포함' }, { card: 'Z9', quote: 'Python' }, null], cards).length, 0);
  assert.equal(realEvidence('Python', cards).length, 0);
});

/** answers를 차례로 돌려주는 가짜 claude -p로 판단한다 */
async function runWithClaude(...answers) {
  const prompts = [];
  const call = async ({ prompt }) => {
    prompts.push(prompt);
    return { output: { requirements: (answers.shift() ?? []).map((c) => c.functionCall.args) }, cost: 0 };
  };
  return { ...(await judgePosting({ posting, cards, call })), prompts };
}

test('Claude: 한 번에 받은 답을 검사해 분류한다', async () => {
  const result = await runWithClaude([python, check('React 개발 경험', none)]);
  assert.deepEqual([result.verdict, result.prompts.length], ['준비 필요', 1]);
});

test('Claude: 거절된 조건만 다시 묻고, 맞게 기록한 조건은 그대로 둔다', async () => {
  const result = await runWithClaude([fake, check('React 개발 경험', none)], [python]);
  assert.deepEqual(result.requirements.map((r) => r.status), ['부족', '충족']);
  assert.match(result.prompts[1], /거절/);
});

test('Claude: 고치지 않거나 빈 답만 오면 분류하지 않고 3번에서 멈춘다', async () => {
  for (const answers of [[[fake], [], []], [[], [], []]]) {
    const result = await runWithClaude(...answers);
    assert.deepEqual([result.verdict, result.prompts.length], [null, 3]);
  }
});

test('claude -p에 API 키를 넘기지 않고, 오류 출력은 답으로 쓰지 않는다', () => {
  assert.deepEqual(safeEnv({ ANTHROPIC_API_KEY: 'a', ANTHROPIC_AUTH_TOKEN: 'b', GEMINI_API_KEY: 'c', PATH: 'p' }), { PATH: 'p' });
  assert.throws(() => readAnswer('로그인하세요'));
  assert.throws(() => readAnswer('{"is_error":true,"result":"limit"}'), /limit/);
  assert.throws(() => readAnswer('{"is_error":false,"result":"글"}'));
});
