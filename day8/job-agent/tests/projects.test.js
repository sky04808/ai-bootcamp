// 등록된 프로젝트 빼기와 다시 넣기
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadExperiences } from '../lib/experience.js';
import { deleteOff, listProjects, turnOff, turnOn } from '../lib/projects.js';

const card = (name, letter, repo) => `# ${name}\n- 상태: 승인 2026-12-23\n- 출처: https://github.com/me/${repo}\n- 형태: 개인\n- 내 역할: 전체\n- 기술: JS\n\n## ${letter}1. 만들기\n- 한 일: 만듦\n`;
async function folderWith(files) {
  const folder = new URL('experience/', pathToFileURL(`${await mkdtemp(join(tmpdir(), 'projects-'))}/`));
  await mkdir(folder);
  await Promise.all(Object.entries(files).map(([name, text]) => writeFile(new URL(name, folder), text)));
  return folder;
}
const names = async (folder) => { const { projects, off } = await listProjects(folder); return [projects.map((p) => p.file), off.map((p) => p.file)]; };

test('빼면 분석에서 빠지고, 다시 넣으면 내용이 그대로다', async () => {
  const folder = await folderWith({ 'a.md': card('가', 'A', 'a'), 'b.md': card('나', 'B', 'b') });
  const before = await readFile(new URL('a.md', folder), 'utf8');
  await turnOff(folder, 'a.md');
  assert.deepEqual(await names(folder), [['b.md'], ['a.md']]);
  assert.deepEqual((await loadExperiences(folder)).cards.map((c) => c.id), ['B0', 'B1']);
  await turnOn(folder, 'a.md');
  assert.deepEqual(await names(folder), [['a.md', 'b.md'], []]);
  assert.equal(await readFile(new URL('a.md', folder), 'utf8'), before);
});

test('빼 둔 프로젝트만 지운다', async () => {
  const folder = await folderWith({ 'a.md': card('가', 'A', 'a'), 'b.md': card('나', 'B', 'b') });
  for (const bad of ['a.md', '../a.md', null]) assert.equal(await deleteOff(folder, bad), null);
  await turnOff(folder, 'a.md');
  assert.deepEqual(await deleteOff(folder, 'a.md'), { file: 'a.md' });
  assert.deepEqual(await names(folder), [['b.md'], []]);
});

test('목록에 없는 파일은 옮기지 않는다', async () => {
  const folder = await folderWith({ 'a.md': card('가', 'A', 'a') });
  for (const bad of ['../a.md', 'off/a.md', '없음.md', null]) assert.deepEqual([await turnOff(folder, bad), await turnOn(folder, bad)], [null, null]);
});

test('같은 저장소가 등록돼 있으면 확인받고 서로 바꾼다', async () => {
  const folder = await folderWith({ 'a.md': card('다듬은 카드', 'F', 'app') });
  await turnOff(folder, 'a.md');
  await writeFile(new URL('a.md', folder), card('새 카드', 'A', 'App'));
  assert.deepEqual(await turnOn(folder, 'a.md'), { file: null, same: '새 카드' });
  await turnOn(folder, 'a.md', { confirmed: true });
  const { projects, off } = await listProjects(folder);
  assert.deepEqual([projects.map((p) => p.name), off.map((p) => p.name)], [['다듬은 카드'], ['새 카드']]);
});

test('카드 글자가 겹치면 새 글자를 쓴다', async () => {
  const folder = await folderWith({ 'a.md': card('가', 'A', 'a') });
  await turnOff(folder, 'a.md');
  await writeFile(new URL('b.md', folder), card('나', 'A', 'b'));
  await turnOn(folder, 'a.md');
  const { cards, problems } = await loadExperiences(folder);
  assert.deepEqual([cards.map((c) => c.id), problems], [['B0', 'B1', 'A0', 'A1'], []]);
});
