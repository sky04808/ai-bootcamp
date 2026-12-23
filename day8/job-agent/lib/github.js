// 공개 GitHub 저장소의 README와 사용 언어를 읽고, 고르면 주요 코드도 읽는다. api.github.com과 raw.githubusercontent.com만 부른다.
import { cleanFiles, pickFiles } from './code.js';
import { removeComments } from './html.js';

export const MAX_README = 40000;
const MAX_RAW = 200000; // 정리하기 전에 읽는 최대 글자 수

/** GitHub 저장소 주소만 받는다. 아니면 null */
export function parseRepo(url) {
  const match = String(url ?? '').trim()
    .match(/^(?:https:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$/);
  if (!match) return null;
  const repo = match[2].replace(/\.git$/, '');
  if (!repo || /^\.+$/.test(repo)) return null;
  return { owner: match[1], repo, url: `https://github.com/${match[1]}/${repo}` };
}

/** 그림, 태그, 강조 기호를 지워 글만 남긴다. AI가 옮긴 문장을 이 글과 그대로 비교한다 */
export function cleanReadme(text) {
  return removeComments(text)
    // 닫지 않은 괄호가 많은 글에서 멈추지 않게 길이를 제한한다
    .replace(/!\[[^\]]{0,500}\]\([^)]{0,1000}\)/g, '')
    .replace(/\[([^\]]{0,500})\]\([^)]{0,1000}\)/g, '$1')
    .replace(/<\/?[a-z][^<>]*>/gi, ' ')
    .replace(/\*\*|`/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

export async function readRepo({ owner, repo }, { fetchFn = fetch, signal, code = false } = {}) {
  const get = async (path, accept, optional = false) => {
    const res = await fetchFn(`https://api.github.com/repos/${owner}/${repo}${path}`, {
      headers: { accept, 'user-agent': 'job-agent' }, signal,
    });
    if (res.status === 404 && optional) return null;
    if (res.status === 404) throw new Error(code ? '저장소를 찾지 못했습니다. 공개 저장소인지 확인하세요.' : 'README를 찾지 못했습니다. 공개 저장소인지, README가 있는지 확인하세요.');
    if (res.status === 403 || res.status === 429) throw new Error('GitHub 요청 한도를 넘었습니다. 한 시간 안에 다시 시도해 주세요.');
    if (!res.ok) throw new Error(`GitHub에서 읽지 못했습니다 (${res.status}).`);
    return res;
  };
  const readFiles = async () => {
    const { tree = [] } = await (await get('/git/trees/HEAD?recursive=1', 'application/vnd.github+json')).json();
    const files = await Promise.all(pickFiles(tree).map(async (path) => {
      const res = await fetchFn(`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`, { signal });
      return { path, text: res.ok ? await res.text() : '' };
    }));
    return cleanFiles(files);
  };
  // 코드를 읽을 때는 README가 없어도 된다
  const [readme, languages, files] = await Promise.all([
    get('/readme', 'application/vnd.github.raw+json', code).then((r) => r?.text() ?? ''),
    get('/languages', 'application/vnd.github+json').then((r) => r.json()),
    code ? readFiles() : [],
  ]);
  const text = cleanReadme(readme.slice(0, MAX_RAW));
  if (!text && files.length === 0) throw new Error(code ? 'README도 읽을 코드도 없습니다.' : 'README가 비어 있습니다.');
  return { readme: text.slice(0, MAX_README), cut: text.length > MAX_README || readme.length > MAX_RAW, languages: Object.keys(languages), files };
}
