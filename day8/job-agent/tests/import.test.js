import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from '../lib/app.js';
import { parseExperience } from '../lib/experience.js';
import { cleanReadme, parseRepo, readRepo } from '../lib/github.js';
import { checkField } from '../lib/import.js';

test('GitHub 저장소 주소만 받는다', () => {
  assert.equal(parseRepo('https://github.com/me/my.app.git').url, 'https://github.com/me/my.app');
  assert.equal(parseRepo('github.com/me/app/tree/main?x=1#a').repo, 'app');
  for (const bad of ['', null, 'http://localhost/a/b', 'https://github.com.evil.com/a/b', 'https://evil.com/github.com/a/b',
    'https://github.com/me', 'https://github.com/me/..', 'https://github.com/a@b/c', 'file:///c:/x']) assert.equal(parseRepo(bad), null, String(bad));
});

test('README에서 그림과 태그를 지우고 글은 남긴다', () => {
  assert.equal(cleanReadme('# 앱\n![뱃지](https://a.b)\n<br>\n**40% 이상** [문서](x.md) `코드`'), '# 앱\n\n40% 이상 문서 코드');
});

test('닫지 않은 괄호가 가득한 README에도 멈추지 않는다', () => {
  const started = performance.now();
  for (const bad of ['[', '![](', '<!--', '<a ']) cleanReadme(bad.repeat(200000 / bad.length));
  assert.ok(performance.now() - started < 3000);
});

test('README에 없는 근거와 숫자는 빨갛게, 빈칸은 빈칸으로 표시한다', () => {
  const mark = (value, quote) => checkField({ value, quote }, '레시피 1,161개를 연동').mark;
  assert.deepEqual([mark('1161개 연동함', '1,161개를 연동'), mark('2,000개 연동함', '1,161개를 연동'), mark('연동함', '없는 글'), mark('', '')],
    ['ok', 'red', 'red', 'empty']);
});

test('저장소가 없거나 한도를 넘으면 이유를 알린다', async () => {
  const read = (status) => readRepo({ owner: 'a', repo: 'b' }, { fetchFn: async () => new Response('{}', { status }) });
  await assert.rejects(read(404), /README/);
  await assert.rejects(read(403), /한도/);
});

let server, base, experience, dataRoot;
before(async () => {
  dataRoot = pathToFileURL(`${await mkdtemp(join(tmpdir(), 'import-'))}/`);
  experience = new URL('experience/', dataRoot);
  await mkdir(experience);
  const field = (value, quote = value) => ({ value, quote });
  const output = {
    name: '앱',
    info: { 기간: field(''), 형태: field('1인 개발'), 기술: field('Python'), 소개: field('도구'), 성과: field('') },
    cards: [{ title: '빠르게', fields: { 문제: field('느림'), '한 일': field('빠르게 고침'), 결과: field('') } }],
  };
  const fetchFn = async (url) => (url.endsWith('/languages') ? Response.json({ Python: 1 }) : new Response('1인 개발 도구. 느림. 빠르게 고침'));
  server = createServer(createApp({ root: new URL('../', import.meta.url), dataRoot, experience, fetchFn, call: async () => ({ output, cost: 0 }) }));
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = async (path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
};
const project = (role) => ({ name: '앱', role, info: { 형태: '1인 개발', 기술: 'Python' }, cards: [{ title: '빠르게\n## Z9. 끼워넣기', 문제: '', '한 일': '고침\n- 상태: 초안', 결과: '' }] });

test('내 역할을 채워야 저장하고, 줄바꿈으로 형식을 깨지 못하며, 있던 카드는 확인받고 바꾼다', async () => {
  const { id, exists, cards } = await post('/api/import', { url: 'https://github.com/me/My_App' });
  assert.deepEqual([exists, cards[0].fields['한 일'].mark], [false, 'ok']);
  const empty = await post('/api/import/save', { id, project: project(' ') });
  assert.equal(empty.status, 400);
  assert.match(empty.error, /내 역할/);
  assert.deepEqual(await readdir(experience), []);

  assert.equal((await post('/api/import/save', { id, project: project('전체') })).saved, 'my-app.md');
  const saved = parseExperience(await readFile(new URL('my-app.md', experience), 'utf8'));
  assert.deepEqual([saved.approved, saved.cards.map((c) => c.id), saved.problems], [true, ['A0', 'A1'], []]);

  assert.equal((await post('/api/import/save', { id, project: project('일부') })).saved, null);
  assert.equal((await post('/api/import/save', { id, project: project('일부'), confirmed: true })).saved, 'my-app.md');
  assert.deepEqual(await readdir(experience), ['my-app.md']);
  assert.equal((await readdir(new URL('cache/backup/', dataRoot))).length, 1);
});

test('GitHub가 아닌 주소와 모르는 id는 거절한다', async () => {
  assert.equal((await post('/api/import', { url: 'http://127.0.0.1/a/b' })).status, 400);
  assert.equal((await post('/api/import/save', { id: '없음', project: project('전체') })).status, 404);
});
