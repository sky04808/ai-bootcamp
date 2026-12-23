// 저장소의 주요 코드 파일을 고르고, 비밀값과 연락처를 가린다. "코드도 읽기"를 골랐을 때만 쓴다.
export const MAX_FILES = 12;
const MAX_TOTAL = 80000;     // AI에게 보내는 코드의 최대 글자 수
const MAX_SIZE = 300000;     // 이보다 큰 파일은 데이터이거나 자동으로 만든 것으로 본다
const MAX_MANIFESTS = 3;
const MAX_TESTS = 1;

const MANIFEST = /^(package\.json|requirements\.txt|pyproject\.toml|build\.gradle(\.kts)?|pom\.xml|go\.mod|Cargo\.toml|Gemfile|composer\.json|pubspec\.yaml|Dockerfile)$/;
const SOURCE = /\.(py|js|mjs|cjs|ts|tsx|jsx|vue|svelte|java|kt|go|rs|rb|php|cs|c|cpp|swift|dart|sql)$/i;
const PAGE = /\.(html|css|scss)$/i;
const SKIP_FOLDER = /(^|\/)(\.[^/]*|node_modules|vendor|dist|build|out|target|coverage|venv|env|__pycache__|migrations|snapshots|fixtures|data|libs?\/vendor)\//i;
const SKIP_FILE = /^\.|\.min\.|\.d\.ts$|[-_.]data\.|secret|credential|password|(^|[._-])(keys?|tokens?)([._-]|$)/i;
const TEST = /(^|\/)(tests?|__tests__|spec)\/|(^|\/)test_|[._](test|spec)\./i;
const ENTRY = /^(main|app|index|server|agent|api|routes?|tools?|core)\./i;

/** 파일 목록에서 읽을 파일을 고른다. 여러 폴더에서 고르게 뽑아 한 부분에 치우치지 않게 한다 */
export function pickFiles(tree) {
  const files = tree
    .filter(({ path, type, mode, size }) => type === 'blob' && mode !== '120000' && size > 0 && size <= MAX_SIZE && !SKIP_FOLDER.test(path))
    .map(({ path, size }) => ({ path, size, name: path.split('/').at(-1), folder: path.split('/').slice(0, -1).join('/') }))
    .filter(({ name }) => !SKIP_FILE.test(name));
  const depth = ({ path }) => path.split('/').length;
  const score = (f) => (SOURCE.test(f.name) ? 1e6 : 0) + (ENTRY.test(f.name) ? 3e4 : 0) + Math.min(f.size, 60000);

  const manifests = files.filter((f) => MANIFEST.test(f.name)).sort((a, b) => depth(a) - depth(b)).slice(0, MAX_MANIFESTS);
  const code = files.filter((f) => SOURCE.test(f.name) || PAGE.test(f.name)).sort((a, b) => score(b) - score(a));
  const tests = code.filter((f) => TEST.test(f.path)).slice(0, MAX_TESTS);

  const folders = new Map();
  for (const f of code.filter((c) => !TEST.test(c.path))) folders.set(f.folder, [...(folders.get(f.folder) ?? []), f]);
  const room = MAX_FILES - manifests.length - tests.length;
  const main = [];
  for (let turn = 0; main.length < room && [...folders.values()].some((list) => list.length > turn); turn += 1) {
    main.push(...[...folders.values()].flatMap((list) => list.slice(turn, turn + 1)));
  }
  return [...manifests, ...main.slice(0, room), ...tests].map((f) => f.path);
}

/** 비밀값, 이메일, 전화번호로 보이는 글자를 가린다. 모양으로 찾기 때문에 놓치는 것이 있을 수 있다 */
export function hideSecrets(text) {
  return text
    .replace(/-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----[^-]*(?:-----END [A-Z ]{0,30}PRIVATE KEY-----)?/g, '[가림]')
    .replace(/((?:api[_-]?key|secret|token|passw(?:or)?d|pwd|service[_-]?key)[\w-]{0,30}["']?\s{0,5}[:=]\s{0,5})(["'`])[^"'`\n]{4,300}\2/gi, '$1$2[가림]$2')
    .replace(/([?&](?:api_?|service)?key=)[^&\s"'`]{8,300}/gi, '$1[가림]')
    .replace(/https:\/\/(?:hooks\.slack\.com\/services|(?:\w{1,10}\.)?discord(?:app)?\.com\/api\/webhooks)\/[^\s"'`]{1,300}/gi, '[가림]')
    .replace(/[A-Za-z0-9+_-]{32,}={0,2}/g, (word) => (/\d/.test(word) && /[A-Za-z]/.test(word) ? '[가림]' : word))
    .replace(/[\w.%+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,4}/g, '[가림]')
    .replace(/(?<!\d)01[016789][- .]?\d{3,4}[- .]?\d{4}(?!\d)/g, '[가림]');
}

/** 읽은 파일을 정리한다. 한 줄이 아주 긴 파일은 압축한 코드라 뺀다 */
export function cleanFiles(files) {
  const readable = files.filter(({ text }) => text.trim() && !text.includes('\0') && text.length / text.split('\n').length < 300);
  const limit = Math.floor(MAX_TOTAL / Math.max(readable.length, 5));
  // 잘린 곳에 비밀값이 걸치지 않게 먼저 가리고 자른다
  return readable.map(({ path, text }) => {
    const safe = hideSecrets(text);
    return { path, text: safe.slice(0, limit), cut: safe.length > limit };
  });
}
