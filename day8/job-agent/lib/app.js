// 화면이 부르는 서버. 판단 결과는 서버가 기억하고, 브라우저가 보낸 값은 다시 검사한다.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { loadExperiences, parseExperience } from './experience.js';
import { judgePosting } from './agent.js';
import { classify } from './judge.js';
import { MAX_IMAGES, readCapture, readImage } from './capture.js';
import { LinkError, readLink } from './link.js';
import { MAX_QUESTION, answerQuestion } from './chat.js';
import { deleteOff, listProjects, turnOff, turnOn } from './projects.js';
import { parseRepo, readRepo } from './github.js';
import { draftCards, findPlace, saveCards, toMarkdown } from './import.js';
import { DEFAULT_QUESTION, checkSentence, countMarks, draftToText, findMissingTech, saveDraft, writeDraft } from './draft.js';

const MAX_BODY = 200000;
const MAX_IMAGE_BODY = 12000000;
const FILES = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/fonts/PretendardVariable.woff2': ['fonts/PretendardVariable.woff2', 'font/woff2'],
  '/intro': ['intro/index.html', 'text/html'],
  '/intro/intro.css': ['intro/intro.css', 'text/css'],
  '/intro/intro.js': ['intro/intro.js', 'text/javascript'],
  '/intro/engine/scrollcraft.css': ['intro/engine/scrollcraft.css', 'text/css'],
  '/intro/engine/scrollcraft.js': ['intro/engine/scrollcraft.js', 'text/javascript'],
};
const HEADERS = {
  'content-security-policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
};

/** 화면에 그대로 보여 줘도 되는 오류 */
class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

async function readJson(req, limit) {
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new UserError('JSON 요청만 받습니다.', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new UserError('내용이 너무 깁니다.', 413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object') return body;
  } catch { /* 아래에서 처리 */ }
  throw new UserError('요청 내용을 읽을 수 없습니다.');
}

/** root: 프로젝트 폴더 URL. call: AI를 부르는 함수 (테스트에서 가짜로 바꾼다) */
export function createApp({ root, call, fetchFn, fetchPage, dataRoot = root, experience = new URL('experience/', root) }) {
  const jobs = new Map(); // id → { title, posting, cards, requirements, original, complete }
  const imports = new Map(); // id → { owner, repo, url }
  const at = (path) => new URL(path, root);

  // 판단 규칙이 바뀌면 예전 결과를 쓰지 않도록 코드 내용도 열쇠에 넣는다
  const readRules = (...names) => Promise.all(names.map((name) => readFile(at(`lib/${name}.js`), 'utf8')));
  const rules = { judge: readRules('agent', 'judge'), draft: readRules('draft', 'judge'), import: readRules('import'), capture: readRules('capture'), chat: readRules('chat', 'judge') };

  async function cached(kind, input, fresh, make) {
    const key = createHash('sha256').update(JSON.stringify([kind, input, await rules[kind]])).digest('hex').slice(0, 32);
    const file = new URL(`cache/${kind}-${key}.json`, dataRoot);
    if (!fresh) {
      try { return { ...JSON.parse(await readFile(file, 'utf8')), cached: true }; } catch { /* 저장된 결과가 없으면 새로 만든다 */ }
    }
    const value = await make();
    if (value.complete !== false) {
      await mkdir(new URL('cache/', dataRoot), { recursive: true });
      await writeFile(file, JSON.stringify(value));
    }
    return { ...value, cached: false };
  }

  const findJob = (id) => {
    const job = jobs.get(id);
    if (!job) throw new UserError('분석 결과를 찾을 수 없습니다. 공고를 다시 분석해 주세요.', 404);
    return job;
  };
  const view = (id, job, extra = {}) => ({
    id, title: job.title, complete: job.complete, requirements: job.requirements,
    verdict: job.complete ? classify(job.requirements) : null, ...extra,
  });
  const recheck = (job, sentences) => sentences.map((s) => checkSentence(s ?? {}, job.cards, findMissingTech(job.requirements)));

  const api = {
    async 'GET /api/info'() {
      const { problems } = await loadExperiences(experience);
      const { projects, off } = await listProjects(experience);
      const names = (await readdir(at('samples/'))).filter((n) => n.endsWith('.md')).sort();
      const samples = await Promise.all(names.map((n) => readFile(at(`samples/${n}`), 'utf8')));
      return { projects, off, problems, samples };
    },

    // 프로젝트를 분석에서 빼거나 다시 넣는다. 파일은 지우지 않는다
    async 'POST /api/project'({ file, on, confirmed }) {
      const moved = on === true ? await turnOn(experience, file, { confirmed: confirmed === true }) : await turnOff(experience, file);
      if (!moved) throw new UserError('프로젝트를 찾을 수 없습니다. 화면을 새로고침해 주세요.', 404);
      return moved;
    },

    // 되돌릴 수 없으므로 빼 둔 프로젝트만, 확인받은 뒤 지운다
    async 'POST /api/project/delete'({ file, confirmed }) {
      if (confirmed !== true) throw new UserError('지우려면 확인이 필요합니다.');
      const deleted = await deleteOff(experience, file);
      if (!deleted) throw new UserError('빼 둔 프로젝트를 찾을 수 없습니다. 화면을 새로고침해 주세요.', 404);
      return deleted;
    },

    // GitHub README로 카드 초안을 만든다. code면 주요 코드도 읽는다. 아직 저장하지 않는다
    async 'POST /api/import'({ url, code, fresh }) {
      const repo = parseRepo(url);
      if (!repo) throw new UserError('GitHub 저장소 주소를 넣어 주세요. 예: https://github.com/이름/저장소');
      const source = await readRepo(repo, { fetchFn, signal: AbortSignal.timeout(20000), code: code === true }).catch((error) => {
        throw new UserError(error.name === 'Error' ? error.message : 'GitHub에 연결하지 못했습니다.', 502);
      });
      const draft = await cached('import', [repo.url, source], fresh === true, () =>
        draftCards({ ...source, call, signal: AbortSignal.timeout(180000) }));
      const place = await findPlace(experience, repo);
      const id = randomUUID();
      imports.set(id, repo);
      return { id, url: repo.url, cut: source.cut, files: source.files.map(({ path, cut }) => ({ path, cut })), exists: place.exists, ...draft };
    },

    // 사람이 승인한 카드만 저장한다. 이미 있는 프로젝트는 한 번 더 확인받고 바꾼다
    async 'POST /api/import/save'({ id, project, confirmed }) {
      const repo = imports.get(id);
      if (!repo) throw new UserError('가져온 내용을 찾을 수 없습니다. 주소를 다시 넣어 주세요.', 404);
      if (!project || !Array.isArray(project.cards) || project.cards.length === 0) throw new UserError('카드가 하나 이상 있어야 합니다.');
      const place = await findPlace(experience, repo);
      const now = new Date(Date.now() + 9 * 3600 * 1000).toISOString();
      const markdown = toMarkdown(project, { url: repo.url, letter: place.letter, today: now.slice(0, 10) });
      const { problems } = parseExperience(markdown, place.file);
      if (problems.length > 0) throw new UserError(`저장하기 전에 채워 주세요. ${problems.join(', ')}`);
      if (place.exists && confirmed !== true) return { saved: null, exists: true };
      await saveCards(experience, place, markdown, new URL('cache/backup/', dataRoot), now.slice(0, 19).replace(/\D/g, ''));
      return { saved: place.file, exists: place.exists };
    },

    // 링크와 캡처는 글로 바꿔 돌려주기만 한다. 사람이 확인한 뒤 분석한다
    async 'POST /api/link'({ url }) {
      try {
        return await readLink(url, { fetchPage, signal: AbortSignal.timeout(20000) });
      } catch (error) {
        if (error instanceof LinkError) throw new UserError(error.message);
        console.error(`링크 읽기 실패: ${error.code ?? error.name}`);
        throw new UserError('사이트에 연결하지 못했습니다. 공고 내용을 복사해 붙여 넣거나 캡처를 올려 주세요.', 502);
      }
    },

    async 'POST /api/capture'({ images }) {
      if (!Array.isArray(images) || images.length === 0 || images.length > MAX_IMAGES) throw new UserError(`이미지는 1~${MAX_IMAGES}장까지 읽을 수 있습니다.`);
      const checked = images.map(readImage);
      if (checked.includes(null)) throw new UserError('읽을 수 없는 이미지입니다.');
      const { text } = await cached('capture', checked, false, async () => ({
        text: await readCapture({ images: checked, call, signal: AbortSignal.timeout(180000) }),
      }));
      if (!text) throw new UserError('이미지에서 채용공고를 찾지 못했습니다.');
      return { text };
    },

    async 'POST /api/judge'({ title, posting, fresh }) {
      if (typeof posting !== 'string' || !posting.trim()) throw new UserError('공고 내용을 넣어 주세요.');
      if (posting.length > 20000) throw new UserError('공고는 20,000자까지 넣을 수 있습니다.');
      const { cards, problems } = await loadExperiences(experience);
      if (problems.length > 0) throw new UserError(`경험 카드를 고쳐야 합니다. ${problems[0]}`);
      if (cards.length === 0) throw new UserError('등록된 내 프로젝트가 없습니다. 먼저 프로젝트를 추가하세요.');
      const result = await cached('judge', [posting, cards], fresh === true, () =>
        judgePosting({ posting, cards, call, signal: AbortSignal.timeout(120000) }));
      const id = randomUUID();
      const job = {
        title: String(title ?? '').trim().slice(0, 80) || '제목 없는 공고',
        posting, cards, requirements: result.requirements, complete: result.complete,
        original: result.requirements.map((r) => r.status),
      };
      jobs.set(id, job);
      return view(id, job, { cached: result.cached });
    },

    // '확인 필요'에 본인이 답하면 다시 분류한다. has가 null이면 답을 취소한다
    async 'POST /api/answer'({ id, index, has }) {
      const job = findJob(id);
      if (job.original[index] !== '확인 필요') throw new UserError('확인이 필요한 조건이 아닙니다.');
      if (![true, false, null].includes(has)) throw new UserError('답이 올바르지 않습니다.');
      const status = { true: '충족', false: '부족', null: '확인 필요' }[has];
      job.requirements = job.requirements.map((r, i) => (i === index ? { ...r, status, answered: has !== null } : r));
      return view(id, job);
    },

    async 'POST /api/draft'({ id, fresh }) {
      const job = findJob(id);
      if (!job.complete) throw new UserError('분석이 끝나지 않은 공고입니다. 다시 분석해 주세요.');
      const { posting, cards } = job;
      const requirements = job.requirements.map((r) => (r.answered ? { ...r, reason: '지원자 본인이 답함' } : r));
      const draft = await cached('draft', [posting, cards, requirements], fresh === true, () =>
        writeDraft({ posting, requirements, cards, call, signal: AbortSignal.timeout(180000) }));
      return { paragraphs: draft.paragraphs, cached: draft.cached };
    },

    // 분석 결과를 보고 묻는 말에 답한다. 판단은 서버가 기억하는 것을 쓰고 바꾸지 않는다
    async 'POST /api/chat'({ ids, question, history }) {
      const asked = typeof question === 'string' ? question.trim() : '';
      if (!asked) throw new UserError('질문을 적어 주세요.');
      if (asked.length > MAX_QUESTION) throw new UserError(`질문은 ${MAX_QUESTION}자까지 쓸 수 있습니다.`);
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > 5) throw new UserError('먼저 공고를 분석해 주세요.');
      const picked = ids.map(findJob);
      const cards = [...new Map(picked.flatMap((job) => job.cards).map((c) => [c.id, c])).values()];
      const past = (Array.isArray(history) ? history : []).slice(-6)
        .map((h) => ({ question: String(h?.question ?? '').slice(0, MAX_QUESTION), answer: String(h?.answer ?? '').slice(0, 2000) }));
      const seen = picked.map(({ title, complete, requirements }) => ({ title, complete, requirements }));
      const { points, next } = await cached('chat', [asked, past, seen, cards], false, () =>
        answerQuestion({ question: asked, history: past, jobs: seen, cards, call, signal: AbortSignal.timeout(120000) }));
      return { points, next };
    },

    async 'POST /api/check'({ id, sentence }) {
      return recheck(findJob(id), [sentence])[0];
    },

    async 'POST /api/save'({ id, paragraphs, confirmed }) {
      const job = findJob(id);
      if (!Array.isArray(paragraphs)) throw new UserError('초안이 올바르지 않습니다.');
      const checked = paragraphs
        .map((p) => ({ title: String(p?.title ?? ''), sentences: recheck(job, Array.isArray(p?.sentences) ? p.sentences : []).filter((s) => s.text) }))
        .filter((p) => p.sentences.length > 0);
      if (checked.length === 0) throw new UserError('저장할 문장이 없습니다.');
      const left = { red: countMarks(checked, 'red'), write: countMarks(checked, 'write') };
      if ((left.red > 0 || left.write > 0) && confirmed !== true) return { saved: null, left };
      const text = draftToText({ question: DEFAULT_QUESTION, paragraphs: checked });
      return { saved: await saveDraft(new URL('drafts/', dataRoot), job.title, text), left };
    },
  };

  return async function handle(req, res) {
    for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
    const send = (status, data) => {
      res.statusCode = status;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(data));
    };
    try {
      // 다른 사이트가 주소를 속여 내 컴퓨터의 서버를 부르지 못하게 한다
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) throw new UserError('허용하지 않는 주소입니다.', 403);
      const path = req.url.split('?')[0];
      if (req.method === 'GET' && Object.hasOwn(FILES, path)) {
        const [file, type] = FILES[path];
        res.setHeader('content-type', `${type}; charset=utf-8`);
        return res.end(await readFile(at(`public/${file}`)));
      }
      const route = `${req.method} ${path}`;
      if (!Object.hasOwn(api, route)) throw new UserError('없는 주소입니다.', 404);
      return send(200, await api[route](req.method === 'POST' ? await readJson(req, path === '/api/capture' ? MAX_IMAGE_BODY : MAX_BODY) : {}));
    } catch (error) {
      if (error instanceof UserError) return send(error.status, { error: error.message });
      console.error(error.message);
      const timeout = error.name === 'TimeoutError' || error.name === 'AbortError';
      return send(502, { error: timeout ? 'AI의 답이 너무 오래 걸립니다. 다시 시도해 주세요.' : 'AI를 부르지 못했습니다. 잠시 뒤 다시 시도해 주세요.' });
    }
  };
}
