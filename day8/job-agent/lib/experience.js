// 경험 카드(Markdown)를 읽고 형식을 검사한다.
import { readdir, readFile } from 'node:fs/promises';

const PROJECT_FIELDS = ['상태', '출처', '기간', '형태', '내 역할', '기술', '소개', '성과'];
const CARD_FIELDS = ['문제', '한 일', '결과'];
const MUST_FILL = ['상태', '출처', '형태', '내 역할', '기술', '한 일'];

/**
 * Markdown 파일 하나를 읽는다.
 * cards의 첫 카드는 프로젝트 전체 정보다 (번호는 F0처럼 0).
 * problems는 꼭 고칠 것, blanks는 비어 있어서 채우면 좋은 칸이다.
 */
export function parseExperience(markdown, fileName = '') {
  const problems = [];
  const blanks = [];
  const sections = [];
  let project = '';

  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const card = line.match(/^## ([A-Z])([1-9]\d*)\. (.+)$/);
    const field = line.match(/^- ([^:]+):\s*(.*)$/);
    if (/^# /.test(line) && !project) {
      project = line.slice(2).trim();
      sections.push({ id: '', title: '프로젝트 정보', fields: {} });
    } else if (card) {
      sections.push({ id: card[1] + card[2], title: card[3], fields: {} });
    } else if (field && sections.length > 0) {
      sections.at(-1).fields[field[1].trim()] = field[2].trim();
    } else {
      problems.push(`${fileName}: 형식에 맞지 않는 줄 "${line.slice(0, 40)}"`);
    }
  }
  if (!project) return { project, state: '', approved: false, cards: [], problems: [`${fileName}: "# 프로젝트 이름"이 없음`], blanks };

  const letters = new Set(sections.slice(1).map((s) => s.id[0]));
  if (letters.size !== 1) problems.push(`${fileName}: 카드 번호는 한 가지 영문자로 시작해야 함`);
  sections[0].id = `${[...letters][0] ?? '?'}0`;

  sections.forEach((section, index) => {
    const allowed = index === 0 ? PROJECT_FIELDS : CARD_FIELDS;
    for (const name of Object.keys(section.fields)) {
      if (!allowed.includes(name)) problems.push(`${section.id}: 모르는 칸 "${name}"`);
    }
    for (const name of allowed) {
      if (section.fields[name]) continue;
      (MUST_FILL.includes(name) ? problems : blanks).push(`${section.id}: "${name}" 칸이 비어 있음`);
    }
  });

  const { 상태: state = '', 출처: source = '' } = sections[0].fields;
  const cards = sections.map(({ id, title, fields }) => {
    // AI에게 보여 주는 글과 근거를 확인하는 글이 같아야 하므로 여기서 한 번만 만든다
    const shown = Object.entries(fields).filter(([name, value]) => value && name !== '상태' && name !== '출처');
    return { id, project, source, title, text: [title, ...shown.map(([name, value]) => `${name}: ${value}`)].join('\n') };
  });
  return { project, state, approved: state.startsWith('승인'), cards, problems, blanks };
}

/** 폴더의 카드를 모두 읽는다. 승인하지 않은 파일은 includeDraft일 때만 쓴다 */
export async function loadExperiences(folder, { includeDraft = false } = {}) {
  const names = (await readdir(folder)).filter((name) => name.endsWith('.md')).sort();
  const files = await Promise.all(names.map(async (name) =>
    ({ name, ...parseExperience(await readFile(new URL(name, folder), 'utf8'), name) })));

  const problems = files.flatMap((f) => f.problems);
  const seen = new Set();
  for (const { id } of files.flatMap((f) => f.cards)) {
    if (seen.has(id)) problems.push(`${id}: 카드 번호가 겹침`);
    seen.add(id);
  }
  return {
    cards: files.filter((f) => f.approved || includeDraft).flatMap((f) => f.cards),
    drafts: files.filter((f) => !f.approved).map((f) => f.name),
    problems,
    blanks: files.flatMap((f) => f.blanks),
  };
}
