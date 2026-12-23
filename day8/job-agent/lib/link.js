// 사용자가 넣은 공고 링크 한 건을 읽는다. 내부 주소는 막고, robots.txt가 막은 곳은 읽지 않는다.
import { lookup as dnsLookup } from 'node:dns';
import { get as httpsGet } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { findBlocks, removeBlocks, removeComments } from './html.js';
import { removeHidden } from './judge.js';

const MAX_BYTES = 3_000_000;
const MAX_TEXT = 20000;
const MAX_REDIRECTS = 3;
const AGENT = 'job-agent';
const PASTE = '공고 내용을 복사해 붙여 넣거나 캡처를 올려 주세요.';

/** 화면에 그대로 보여 줄 오류 */
export class LinkError extends Error {}

// 공인 인터넷 주소가 아닌 곳 (내 컴퓨터, 공유기, 클라우드 내부 주소 등)
const blocked = new BlockList();
for (const [address, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) {
  blocked.addSubnet(address, prefix, 'ipv4');
}
const publicV6 = new BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
for (const [address, prefix] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]]) blocked.addSubnet(address, prefix, 'ipv6');

export function isPublicAddress(address) {
  const kind = isIP(address);
  if (kind === 4) return !blocked.check(address, 'ipv4');
  return kind === 6 && publicV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
}

export function checkUrl(text) {
  let url;
  try { url = new URL(String(text ?? '').trim()); } catch { throw new LinkError('주소가 올바르지 않습니다. https:// 로 시작하는 공고 주소를 넣어 주세요.'); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) throw new LinkError('https:// 로 시작하는 일반 주소만 읽을 수 있습니다.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) ? !isPublicAddress(host) : !host.includes('.')) throw new LinkError('읽을 수 없는 주소입니다.');
  return url;
}

/** 이름을 주소로 바꾼 뒤 검사하고, 검사한 그 주소로만 연결하게 한다 */
export function safeLookup(host, options, done, resolve = dnsLookup) {
  resolve(host, { ...options, all: true }, (error, list) => {
    if (error) return done(error);
    if (list.length === 0 || !list.every((item) => isPublicAddress(item.address))) return done(new LinkError('읽을 수 없는 주소입니다.'));
    return options.all ? done(null, list) : done(null, list[0].address, list[0].family);
  });
}

/** 주소 하나를 읽는다. 다른 주소로 넘기는 응답은 따라가지 않고 그대로 돌려준다 */
export function fetchOnce(url, signal) {
  return new Promise((resolve, reject) => {
    const req = httpsGet(url, { lookup: safeLookup, signal, headers: { 'user-agent': AGENT, accept: 'text/html,text/plain', 'accept-language': 'ko' } }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BYTES) req.destroy(new LinkError(`페이지가 너무 큽니다. ${PASTE}`));
        else chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
  });
}

/** robots.txt 규칙 하나와 비교한다. *는 아무 글자, 맨 끝의 $는 주소의 끝이다 */
function matchRule(rule, path) {
  const toEnd = rule.endsWith('$');
  const [first, ...rest] = (toEnd ? rule.slice(0, -1) : rule).split('*');
  if (!path.startsWith(first)) return false;
  if (rest.length === 0) return !toEnd || path === first;
  const tail = toEnd ? rest.pop() : '';
  let at = first.length;
  for (const part of rest) {
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return path.endsWith(tail) && path.length - tail.length >= at;
}

/** robots.txt에서 우리 이름이나 모두(*)에게 적용되는 규칙으로 path를 읽어도 되는지 본다 */
export function robotsAllow(text, path) {
  const groups = [];
  let open = false;
  for (const raw of text.split(/\r?\n/)) {
    const [, name, value] = raw.replace(/#.*/, '').match(/^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/) ?? [];
    const key = name?.toLowerCase();
    if (key === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1).agents.push(value.toLowerCase());
      open = true;
    } else if (key === 'allow' || key === 'disallow') {
      open = false;
      if (value && groups.length > 0) groups.at(-1).rules.push({ allow: key === 'allow', value });
    }
  }
  const mine = groups.filter((g) => g.agents.includes(AGENT));
  const rules = (mine.length > 0 ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  const matches = ({ value }) => matchRule(value, path);
  // 가장 긴 규칙이 이기고, 길이가 같으면 허용이 이긴다
  const best = rules.filter(matches).sort((a, b) => b.value.length - a.value.length || b.allow - a.allow)[0];
  return best ? best.allow : true;
}

function decode({ headers, body }) {
  const charset = /charset=["']?([\w-]+)/i.exec(headers['content-type'] ?? '')?.[1]
    ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.subarray(0, 2048).toString('latin1'))?.[1] ?? 'utf-8';
  try { return new TextDecoder(charset).decode(body); } catch { return body.toString('utf8'); }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', bull: '•', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
const unescape = (text) => text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? all;
  const code = parseInt(hex ?? dec, hex ? 16 : 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

const HIDDEN_BLOCKS = ['script', 'style', 'noscript', 'svg', 'nav', 'header', 'footer', 'template', 'select'];

export function htmlToText(html) {
  return removeHidden(unescape(removeBlocks(removeComments(html), HIDDEN_BLOCKS)
    .replace(/\s+/g, ' ')
    .replace(/<li\b[^<>]*>/gi, '\n- ')
    .replace(/<\/?(?:p|div|br|ul|ol|tr|h[1-6]|section|article|dt|dd|table)\b[^<>]*>/gi, '\n')
    .replace(/<[^<>]*>/g, ' ')))
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n')
    .replace(/\s?[•●▪]\s?/g, '\n- ') // 한 줄로 붙은 항목을 나눈다
    .replace(/\n- *\n/g, '\n- ').trim();
}

/** 채용공고용 구조화 데이터(JobPosting)가 있으면 그 내용을 쓰고, 없으면 화면 글을 쓴다 */
export function extractPosting(html) {
  const screen = screenText(html);
  for (const { open, inner: json } of findBlocks(html, ['script'])) {
    if (!open.includes('application/ld+json')) continue;
    try {
      const data = JSON.parse(json);
      const job = [data, ...(Array.isArray(data) ? data : []), ...(data['@graph'] ?? [])].find((d) => [d?.['@type']].flat().includes('JobPosting'));
      if (!job?.description) continue;
      const title = [job.hiringOrganization?.name, job.title].filter((t) => typeof t === 'string').join(' - ');
      // 설명 안의 태그가 한 번 더 감싸여 있는 경우가 있어 먼저 푼다. 줄바꿈은 살린다
      const body = [job.description, job.qualifications, job.experienceRequirements, job.skills].filter((t) => typeof t === 'string')
        .map((t) => htmlToText(unescape(t).replace(/\r?\n/g, '<br>'))).join('\n\n');
      const posting = `# ${htmlToText(title)}\n\n${body}`;
      // 요약만 들어 있는 사이트도 있어, 자격 요건이 화면 글에만 있으면 화면 글을 쓴다
      return posting.length < SHORT && screen.length > posting.length && LOOKS_LIKE_JOB.test(screen) ? screen : posting;
    } catch { /* 읽을 수 없는 데이터는 건너뛴다 */ }
  }
  return screen;
}

function screenText(html) {
  const [title] = findBlocks(html, ['title']);
  const [main] = findBlocks(html, ['main', 'article'], { last: true });
  const body = main?.inner ?? html.slice(Math.max(html.search(/<body\b/i), 0));
  return `# ${htmlToText(title?.inner ?? '')}\n\n${htmlToText(body)}`;
}

const SHORT = 300; // 이보다 짧으면 빠진 내용이 있을 수 있다
const LOOKS_LIKE_JOB = /자격\s*(?:요건|조건)|지원\s*자격|우대\s*(?:사항|조건)|필수\s*(?:요건|조건|사항)|이런\s*분|requirements|qualifications/i;

export async function readLink(text, { fetchPage = fetchOnce, signal } = {}) {
  let url = checkUrl(text);
  const allowed = new Map();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!allowed.has(url.origin)) {
      const robots = await fetchPage(new URL('/robots.txt', url), signal);
      if (robots.status >= 500) throw new LinkError(`사이트의 자동 접근 규칙을 확인하지 못했습니다. ${PASTE}`);
      allowed.set(url.origin, robots.status === 200 ? decode(robots) : '');
    }
    if (!robotsAllow(allowed.get(url.origin), url.pathname + url.search)) throw new LinkError(`이 사이트는 자동으로 읽는 것을 허용하지 않습니다. ${PASTE}`);

    const page = await fetchPage(url, signal);
    if ([301, 302, 303, 307, 308].includes(page.status) && page.headers.location) {
      url = checkUrl(new URL(page.headers.location, url).href);
      continue;
    }
    if (page.status !== 200) throw new LinkError(`페이지를 읽지 못했습니다 (${page.status}). ${PASTE}`);
    if (!/text\/(html|plain)/.test(page.headers['content-type'] ?? '')) throw new LinkError(`글로 된 페이지가 아닙니다. ${PASTE}`);
    const posting = extractPosting(decode(page));
    // 로그인 화면이나 이미지로 된 공고를 공고인 것처럼 분석하지 않게 한다
    if (!LOOKS_LIKE_JOB.test(posting)) throw new LinkError(`페이지에서 자격 요건을 찾지 못했습니다. 로그인이 필요하거나 이미지로 된 공고일 수 있습니다. ${PASTE}`);
    return { text: posting.slice(0, MAX_TEXT), cut: posting.length > MAX_TEXT, short: posting.length < SHORT, closed: /마감된\s*(?:공고|포지션|채용)/.test(posting) };
  }
  throw new LinkError(`다른 주소로 너무 많이 넘어갑니다. ${PASTE}`);
}
