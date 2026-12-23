// 링크와 캡처로 공고 넣기. 진짜 사이트와 AI는 부르지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkUrl, extractPosting, isPublicAddress, readLink, robotsAllow, safeLookup } from '../lib/link.js';
import { readCapture, readImage } from '../lib/capture.js';
import { readAnswer } from '../lib/claude.js';

const page = (body, headers = {}, status = 200) => ({ status, headers: { 'content-type': 'text/html', ...headers }, body: Buffer.from(body) });
const site = (pages) => async (url) => pages[url.href] ?? page('', {}, 404);

test('내부 주소와 https가 아닌 주소는 막는다', () => {
  for (const bad of ['http://a.com/1', 'https://localhost/', 'https://127.0.0.1/', 'https://2130706433/', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://192.168.0.1/', 'https://169.254.169.254/',
    'https://a.com:8443/', 'https://u:p@a.com/', 'file:///c:/x', '공고']) assert.throws(() => checkUrl(bad), bad);
  assert.equal(checkUrl(' https://a.com/jobs/1 ').href, 'https://a.com/jobs/1');
  assert.deepEqual(['8.8.8.8', '10.1.1.1', '2606:4700::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1'].map(isPublicAddress), [true, false, true, false, false, false]);
});

test('이름이 내부 주소를 가리키면 연결하지 않는다', () => {
  const look = (...list) => {
    let result;
    safeLookup('a.com', { all: true }, (error, found) => { result = error ?? found; }, (h, o, done) => done(null, list.map((address) => ({ address, family: 4 }))));
    return result;
  };
  assert.ok(look('8.8.8.8', '127.0.0.1') instanceof Error);
  assert.equal(look('8.8.8.8').length, 1);
});

test('robots.txt의 가장 긴 규칙을 따른다', () => {
  const rules = 'User-agent: bad\nDisallow: /\n\nUser-agent: *\nDisallow: /jobs/\nAllow: /jobs/open\nDisallow: /*.pdf$';
  assert.deepEqual(['/', '/jobs/1', '/jobs/open/1', '/a.pdf', '/a.pdf?x'].map((p) => robotsAllow(rules, p)), [true, false, true, false, true]);
  assert.equal(robotsAllow('User-agent: *\nDisallow:', '/a'), true);
});

test('화면 글이나 구조화 데이터에서 공고를 읽는다', () => {
  const text = extractPosting('<title>공고</title><body><nav>메뉴</nav><script>x</script><h2>자격 요건</h2><ul><li>Python &amp; SQL</li></ul></body>');
  assert.equal(text, '# 공고\n\n자격 요건\n- Python & SQL');
  const job = { '@type': 'JobPosting', title: '개발', hiringOrganization: { name: '회사' }, description: '&lt;p&gt;자격요건&lt;/p&gt;\n• React' };
  assert.equal(extractPosting(`<script type="application/ld+json">${JSON.stringify(job)}</script>`), '# 회사 - 개발\n\n자격요건\n- React');
});

test('보이지 않는 글자를 지우고, 한 줄로 붙은 항목을 나눈다', () => {
  assert.equal(extractPosting('<title>공고</title><body>자격요건 • React\u200b 경험 • Git</body>'), '# 공고\n\n자격요건\n- React 경험\n- Git');
});

test('닫지 않은 태그가 가득한 페이지에도 멈추지 않는다', () => {
  const started = performance.now();
  for (const bad of ['<script ', '<script>', '<!--', '<', '<title>', '<main>', '<script application/ld+json', '<br>', '&#8195;', '&#10; ']) extractPosting(bad.repeat(300000 / bad.length));
  assert.equal(robotsAllow(`User-agent: *\nDisallow: /${'*a'.repeat(30)}$`, `/${'a'.repeat(3000)}b`), true);
  assert.ok(performance.now() - started < 3000);
});

test('허용한 공고는 읽고, 막은 곳과 공고가 아닌 곳은 이유를 알린다', async () => {
  const job = page('<body>자격 요건 Python</body>');
  const read = (pages, url = 'https://a.com/1') => readLink(url, { fetchPage: site(pages) });
  assert.match((await read({ 'https://a.com/1': job })).text, /Python/);
  await assert.rejects(read({ 'https://a.com/robots.txt': page('User-agent: *\nDisallow: /'), 'https://a.com/1': job }), /허용하지 않습니다/);
  await assert.rejects(read({ 'https://a.com/1': page('로그인하세요') }), /자격 요건을 찾지 못했습니다/);
  const move = (location) => page('', { location }, 302);
  assert.match((await read({ 'https://a.com/1': move('https://b.com/2'), 'https://b.com/2': job })).text, /Python/);
  await assert.rejects(read({ 'https://a.com/1': move('https://127.0.0.1/') }), /읽을 수 없는 주소/);
  await assert.rejects(read({ 'https://a.com/1': move('https://b.com/2'), 'https://b.com/robots.txt': page('User-agent: *\nDisallow: /2'), 'https://b.com/2': job }), /허용하지 않습니다/);
  await assert.rejects(read({ 'https://a.com/1': move('/1') }), /너무 많이/);
});

test('이미지 형식을 확인하고 옮긴 글을 돌려준다', async () => {
  const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')}`;
  assert.equal(readImage(jpeg).type, 'image/jpeg');
  for (const bad of [jpeg.replace('jpeg', 'png'), jpeg.replace('image/jpeg', 'text/html'), 'https://a.com/x.png', null]) assert.equal(readImage(bad), null);
  let sent;
  const text = await readCapture({ images: [readImage(jpeg)], call: async (input) => { sent = input; return { output: { text: ' 공고 ' } }; } });
  assert.deepEqual([text, sent.images.length], ['공고', 1]);
  assert.equal(readAnswer('{"type":"system"}\n{"type":"result","structured_output":{"text":"a"}}\n').output.text, 'a');
});
