// 등록된 프로젝트를 보여 주고, 빼거나 다시 넣는다. 빼면 off 폴더로 옮기고, 지우기는 off 폴더에서만 한다.
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { parseExperience } from './experience.js';

const offFolder = (folder) => new URL('off/', folder);
const fileIn = (folder, name) => new URL(encodeURIComponent(name), folder);

async function listFolder(folder) {
  const names = await readdir(folder).catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
  return Promise.all(names.filter((n) => n.endsWith('.md')).sort().map(async (file) => {
    const { project, state, approved, cards } = parseExperience(await readFile(fileIn(folder, file), 'utf8'), file);
    return { file, name: project || file, state, approved, source: cards[0]?.source ?? '', cards: cards.map(({ id, title, text }) => ({ id, title, text })) };
  }));
}

export async function listProjects(folder) {
  const [projects, off] = await Promise.all([listFolder(folder), listFolder(offFolder(folder))]);
  return { projects, off };
}

/** 같은 이름의 파일을 덮어쓰지 않게 뒤에 번호를 붙인다 */
function freeName(file, used) {
  const base = file.replace(/\.md$/, '');
  let name = file;
  for (let n = 2; used.includes(name); n += 1) name = `${base}-${n}.md`;
  return name;
}

export async function turnOff(folder, file) {
  const { projects, off } = await listProjects(folder);
  if (!projects.some((p) => p.file === file)) return null;
  await mkdir(offFolder(folder), { recursive: true });
  const name = freeName(file, off.map((p) => p.file));
  await rename(fileIn(folder, file), fileIn(offFolder(folder), name));
  return { file: name };
}

/** 빼 둔 프로젝트의 파일을 지운다. 등록된 프로젝트는 지우지 않는다 */
export async function deleteOff(folder, file) {
  const { off } = await listProjects(folder);
  if (!off.some((p) => p.file === file)) return null;
  await unlink(fileIn(offFolder(folder), file));
  return { file };
}

/** 같은 저장소의 카드가 이미 등록돼 있으면 확인받은 뒤 서로 바꾼다 */
export async function turnOn(folder, file, { confirmed = false } = {}) {
  const { projects, off } = await listProjects(folder);
  const target = off.find((p) => p.file === file);
  if (!target) return null;
  const same = target.source && projects.find((p) => p.source.toLowerCase() === target.source.toLowerCase());
  if (same && !confirmed) return { file: null, same: same.name };

  const others = projects.filter((p) => p !== same);
  const letters = others.map((p) => p.cards[0]?.id[0]);
  const from = fileIn(offFolder(folder), file);
  // 빼 둔 사이 다른 프로젝트가 같은 카드 글자를 쓰면 새 글자로 바꾼다
  if (letters.includes(target.cards[0]?.id[0])) {
    const letter = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((l) => !letters.includes(l));
    if (!letter) throw new Error('프로젝트는 26개까지 등록할 수 있습니다.');
    await writeFile(from, (await readFile(from, 'utf8')).replace(/^## [A-Z](?=[1-9]\d*\. )/gm, `## ${letter}`));
  }
  if (same) await turnOff(folder, same.file);
  const name = freeName(file, others.map((p) => p.file));
  await rename(from, fileIn(folder, name));
  return { file: name };
}
