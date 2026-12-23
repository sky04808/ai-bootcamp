// 공고 파일을 경험 카드와 비교해 결과를 보여 준다.
// 실행: npm run judge -- samples/frontend.md   (승인 전 카드로 시험하려면 뒤에 --draft, Gemini를 쓰려면 --engine=gemini)
import { readFile } from 'node:fs/promises';
import { loadExperiences } from './lib/experience.js';
import { judgePosting } from './lib/agent.js';
import { readOptions } from './lib/options.js';

const args = process.argv.slice(2);
const files = args.filter((a) => !a.startsWith('--'));
const includeDraft = args.includes('--draft');

async function main() {
  if (files.length === 0) throw new Error('공고 파일을 적어 주세요. 예: npm run judge -- samples/frontend.md');
  const { engine, model, apiKey } = readOptions(args);
  const { cards, drafts, problems } = await loadExperiences(new URL('./experience/', import.meta.url), { includeDraft });
  if (problems.length > 0) throw new Error(`경험 카드를 고쳐야 합니다.\n${problems.join('\n')}`);
  if (drafts.length > 0) console.log(`승인하지 않은 카드: ${drafts.join(', ')} (${includeDraft ? '시험용으로 사용' : '사용하지 않음'})`);

  for (const file of files) {
    const posting = await readFile(file, 'utf8');
    const { requirements, complete, verdict } = await judgePosting({
      posting, cards, engine, model, apiKey, signal: AbortSignal.timeout(120000), log: (t) => console.log(`  · ${t}`),
    });
    console.log(`\n${file} → ${complete ? verdict : '분석이 끝나지 않음 (다시 실행해 주세요)'}`);
    for (const r of requirements) {
      console.log(`[${r.status}] (${r.kind}) ${r.requirement}\n    ${r.reason}`);
      for (const p of r.parts) {
        console.log(`    - ${p.need}: ${p.match}`);
        for (const e of p.evidence) console.log(`      근거 ${e.card} ${e.project}: "${e.quote}"`);
      }
    }
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
