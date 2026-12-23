// 진짜 AI 대신 정한 답을 주는 가짜 함수로 서버를 시험한다.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from '../lib/app.js';

const posting = '자격 요건\n- Python 경험\n- 졸업자';
const judged = [
  { requirement: 'Python 경험', kind: '필수', personal: false, reason: '', parts: [{ need: 'Python', tech: true, match: '직접', evidence: [{ card: 'C0', quote: 'Python' }] }] },
  { requirement: '졸업자', kind: '필수', personal: true, reason: '', parts: [{ need: '졸업', tech: false, match: '없음', evidence: [] }] },
];
const sentence = { text: 'pytest 테스트 함수를 157개 작성했습니다.', kind: '경험', evidence: [{ card: 'C4', quote: '테스트 함수 157개' }] };
// 화면에서 프로젝트를 빼거나 지워도 테스트가 흔들리지 않게 시험용 카드를 쓴다
const card = `# 앱
- 상태: 승인 2026-12-23
- 출처: https://github.com/me/app
- 형태: 개인
- 내 역할: 전체
- 기술: Python, pytest

${[1, 2, 3, 4].map((n) => `## C${n}. 일 ${n}\n- 한 일: ${n === 4 ? 'pytest로 테스트 함수 157개를 작성함' : '만듦'}`).join('\n\n')}
`;
let calls = 0;
const call = async ({ schema }) => {
  calls += 1;
  return { cost: 0, output: schema.properties.paragraphs ? { paragraphs: [{ title: '경험', sentences: [sentence] }] } : { requirements: judged } };
};
let server, base, dataRoot;

before(async () => {
  dataRoot = pathToFileURL(`${await mkdtemp(join(tmpdir(), 'job-'))}/`);
  const experience = new URL('experience/', dataRoot);
  await mkdir(experience);
  await writeFile(new URL('app.md', experience), card);
  server = createServer(createApp({ root: new URL('../', import.meta.url), dataRoot, experience, call }));
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = async (path, body, headers = { 'content-type': 'application/json' }) => {
  const res = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
};

test('판단하고, 본인 답에 따라 다시 분류하고, 답을 취소할 수 있다', async () => {
  const job = await post('/api/judge', { title: '공고', posting });
  assert.equal(job.verdict, '확인 후 지원');
  const answer = async (index, has) => post('/api/answer', { id: job.id, index, has });
  assert.equal((await answer(1, true)).verdict, '지원 추천');
  assert.equal((await answer(1, false)).verdict, '준비 필요');
  assert.equal((await answer(1, null)).verdict, '확인 후 지원');
  assert.equal((await answer(0, false)).status, 400, 'AI가 충족이라고 한 조건은 답으로 바꿀 수 없다');
});

test('같은 공고는 저장된 결과를 쓰고, 다시 분석하면 AI를 새로 부른다', async () => {
  await post('/api/judge', { posting });
  const start = calls;
  assert.equal((await post('/api/judge', { posting })).cached, true);
  assert.equal(calls, start);
  assert.equal((await post('/api/judge', { posting, fresh: true })).cached, false);
  assert.equal(calls, start + 1);
});

test('고친 문장을 다시 검사하고, 문제가 남으면 한 번 더 승인해야 저장한다', async () => {
  const { id } = await post('/api/judge', { title: '../한들', posting });
  const { paragraphs } = await post('/api/draft', { id });
  assert.equal(paragraphs[0].sentences[0].mark, 'ok');
  const changed = { ...paragraphs[0].sentences[0], text: 'pytest 테스트 함수를 500개 작성했습니다.', edited: true, mark: 'ok' };
  assert.equal((await post('/api/check', { id, sentence: changed })).mark, 'red');

  const bad = [{ title: '경험', sentences: [changed] }];
  const first = await post('/api/save', { id, paragraphs: bad });
  assert.deepEqual([first.saved, first.left.red], [null, 1], '브라우저가 보낸 표시를 믿지 않아야 한다');
  assert.equal((await readdir(dataRoot)).includes('drafts'), false);
  const second = await post('/api/save', { id, paragraphs: bad, confirmed: true });
  assert.deepEqual(await readdir(new URL('drafts/', dataRoot)), [second.saved]);
});

test('잘못된 요청과 다른 사이트의 요청을 막는다', async () => {
  assert.equal((await post('/api/judge', { posting: ' ' })).status, 400);
  assert.equal((await post('/api/judge', { posting: 'a'.repeat(20001) })).status, 400);
  assert.equal((await post('/api/judge', { posting }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post('/api/draft', { id: '없음' })).status, 404);
  for (const path of ['/.env', '/server.js', '/experience/care.md', '/../package.json']) assert.equal((await fetch(base + path)).status, 404);
  const status = await new Promise((done) => {
    httpRequest(base, { headers: { host: 'evil.example' } }, (res) => { res.resume(); done(res.statusCode); }).end();
  });
  assert.equal(status, 403);
});

test('소개 페이지가 쓰는 파일이 모두 열리고, 바깥 주소를 부르지 않는다', async () => {
  const res = await fetch(`${base}/intro`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.doesNotMatch(html, /(src|href)="(https?:)?\/\//);
  for (const [, path] of html.matchAll(/(?:src|href)="(\/[^"]*)"/g)) {
    assert.equal((await fetch(base + path)).status, 200, path);
  }
});
