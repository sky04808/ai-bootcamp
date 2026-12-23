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
import { MAX_FILES, cleanFiles, hideSecrets, pickFiles } from '../lib/code.js';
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

test('읽을 코드를 여러 폴더에서 고르고, 비밀값과 데이터 파일은 뺀다', () => {
  const blob = (path, size = 1000) => ({ path, size, type: 'blob', mode: '100644' });
  const skipped = ['.env', '.github/a.js', 'node_modules/a/index.js', 'config/secrets.py', 'api_key.py', 'js/app.min.js', 'js/recipes-data.js', 'a.png', 'dist/app.js'].map((p) => blob(p));
  const picked = pickFiles([...skipped, blob('big.js', 900000), blob('package.json'), blob('web/view.js'), blob('tests/a.test.js'), blob('tests/b.test.js'),
    ...Array.from({ length: 30 }, (_, i) => blob(`src/f${i}.py`, 5000))]);
  assert.equal(picked.length, MAX_FILES);
  assert.ok(picked.includes('package.json') && picked.includes('web/view.js'));
  assert.equal(picked.filter((p) => p.startsWith('tests/')).length, 1);
  assert.ok(!picked.includes('big.js') && !skipped.some((s) => picked.includes(s.path)));
});

test('코드 속 비밀값과 연락처를 가리고 보통 코드는 남긴다', () => {
  const fake = `${'Ab1'.repeat(12)}`;
  for (const bad of [`const x = "${fake}";`, "API_KEY = 'abcd1234'", '"password": "qwer1234"', 'https://a.com/x?serviceKey=abc%2Bdef12345', 'mail me@site.co.kr', '010-1234-5678', `https://discord.com/api/webhooks/1/${fake}`]) {
    const hidden = hideSecrets(bad);
    assert.match(hidden, /\[가림\]/, bad);
    assert.ok(!/Ab1Ab1|abcd1234|qwer1234|def12345|site\.co|5678/.test(hidden), hidden);
  }
  const normal = 'const token = process.env.TOKEN; // 키는 서버에서만 읽는다\nfunction recommend_recipes_by_ingredients_in_fridge() {}';
  assert.equal(hideSecrets(normal), normal);
  assert.deepEqual(cleanFiles([{ path: 'a.js', text: 'x'.repeat(5000) }, { path: 'b.js', text: 'a\nb' }]).map((f) => f.path), ['b.js']);
});

test('코드의 근거는 기술과 한 일에만 인정한다', () => {
  const files = [{ path: 'a.py', text: 'cache.save(result)  # 40% 이상' }];
  const check = (name, value, quote) => checkField({ value, quote }, '앱', { name, files });
  assert.deepEqual([check('한 일', '결과를 저장함', 'cache.save(result)').mark, check('한 일', '결과를 저장함', 'cache.save(result)').file], ['ok', 'a.py']);
  assert.equal(check('결과', '빨라짐', 'cache.save(result)').mark, 'red');
  assert.equal(check('한 일', '90% 줄임', 'cache.save(result)').mark, 'red');
  assert.equal(check('한 일', '저장함', '없는 코드').mark, 'red');
});

test('코드를 읽을 때만 파일을 부르고, README가 없어도 된다', async () => {
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    if (url.endsWith('/readme')) return new Response('', { status: 404 });
    if (url.endsWith('/languages')) return Response.json({ Python: 1 });
    if (url.includes('/git/trees/')) return Response.json({ tree: [{ path: '폴더/main.py', size: 10, type: 'blob', mode: '100644' }] });
    return new Response('print(1)');
  };
  const { files, readme } = await readRepo({ owner: 'a', repo: 'b' }, { fetchFn, code: true });
  assert.deepEqual([readme, files], ['', [{ path: '폴더/main.py', text: 'print(1)', cut: false }]]);
  assert.ok(urls.every((u) => /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//.test(u)));
  urls.length = 0;
  await assert.rejects(readRepo({ owner: 'a', repo: 'b' }, { fetchFn }), /README/);
  assert.equal(urls.length, 2);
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
