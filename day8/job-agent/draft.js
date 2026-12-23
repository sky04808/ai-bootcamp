// 공고를 판단한 뒤 자기소개서 초안을 쓰고, 승인하면 drafts 폴더에 저장한다.
// 실행: npm run draft -- samples/ai-agent.md   (모델 바꾸기: --model=opus)
import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { loadExperiences } from './lib/experience.js';
import { judgePosting } from './lib/agent.js';
import { countMarks, draftToText, saveDraft, writeDraft } from './lib/draft.js';
import { readOptions } from './lib/options.js';

const COLOR = { ok: '\x1b[32m', red: '\x1b[31m', check: '\x1b[33m', write: '\x1b[36m' };
const LABEL = { ok: '근거 있음', red: '근거 없음', check: '확인', write: '직접 쓰기' };
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const here = (path) => new URL(path, import.meta.url);

/** 화면에서 직접 y를 눌러야만 true */
async function confirm(question) {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} (y/N) `);
  rl.close();
  return answer.trim().toLowerCase() === 'y';
}

async function main() {
  if (!file) throw new Error('공고 파일을 적어 주세요. 예: npm run draft -- samples/ai-agent.md');
  const { model } = readOptions(args);
  const { cards, problems } = await loadExperiences(here('./experience/'));
  if (problems.length > 0) throw new Error(`경험 카드를 고쳐야 합니다.\n${problems.join('\n')}`);
  const posting = await readFile(file, 'utf8');

  console.log('공고를 판단하는 중...');
  const { requirements, complete, verdict } = await judgePosting({ posting, cards, signal: AbortSignal.timeout(120000) });
  if (!complete) throw new Error('분석이 끝나지 않았습니다. 다시 실행해 주세요.');
  console.log(`분류: ${verdict}\n초안을 쓰는 중...`);
  const draft = await writeDraft({ posting, requirements, cards, model, signal: AbortSignal.timeout(180000) });

  for (const p of draft.paragraphs) {
    console.log(`\n## ${p.title}`);
    for (const s of p.sentences) {
      console.log(`${COLOR[s.mark]}[${LABEL[s.mark]}]\x1b[0m ${s.text}`);
      if (s.note && s.mark !== 'check') console.log(`    ${s.note}`);
      for (const e of s.evidence) console.log(`    근거 ${e.card} ${e.project}: "${e.quote}"`);
    }
  }
  const [red, write] = ['red', 'write'].map((mark) => countMarks(draft.paragraphs, mark));
  console.log(`\n근거 없는 문장 ${red}개, 직접 쓸 문장 ${write}개`);
  if (!(await confirm('이 초안을 저장할까요?'))) return console.log('저장하지 않았습니다.');
  if (red > 0 && !(await confirm(`근거 없는 문장이 ${red}개 남아 있습니다. 그래도 저장할까요?`))) return console.log('저장하지 않았습니다.');
  const saved = await saveDraft(here('./drafts/'), basename(file, extname(file)), draftToText(draft));
  return console.log(`저장했습니다: drafts/${saved}`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
