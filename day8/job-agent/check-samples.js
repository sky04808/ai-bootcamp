// 가상 공고를 진짜 AI로 판단해 예상 답(samples/expected.json)과 비교한다.
// 실행: npm run check   (선택: -- --times=2 --model=haiku --engine=gemini)
import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import { loadExperiences } from './lib/experience.js';
import { judgePosting } from './lib/agent.js';
import { readOptions } from './lib/options.js';

const GAP_MS = 15000;
const { times, engine, model, apiKey } = readOptions(process.argv.slice(2));
const here = (path) => new URL(path, import.meta.url);
const expected = JSON.parse(await readFile(here('./samples/expected.json'), 'utf8'));
const { cards } = await loadExperiences(here('./experience/'), { includeDraft: true });
let wrong = 0;

async function checkOne(run, name, answer) {
  const started = Date.now();
  const issues = [];
  let cost = 0;
  try {
    const result = await judgePosting({
      posting: await readFile(here(`./samples/${name}`), 'utf8'), cards,
      engine, model, apiKey, signal: AbortSignal.timeout(120000), log: (t) => issues.push(`(참고) ${t}`),
    });
    cost = result.cost;
    if (result.verdict !== answer.verdict) issues.push(`분류 ${result.verdict}, 예상 ${answer.verdict}`);
    for (const [part, allowed] of Object.entries(answer.status)) {
      const found = result.requirements.find((r) => r.requirement.includes(part));
      if (!found) issues.push(`빠진 조건: ${part}`);
      else if (!allowed.includes(found.status)) issues.push(`${part}: ${found.status}, 예상 ${allowed.join('/')} - ${found.reason}`);
    }
    const extra = result.requirements.length - Object.keys(answer.status).length;
    if (extra > 0) issues.push(`조건이 ${extra}개 더 나옴`);
  } catch (error) {
    issues.push(error.message);
  }
  const bad = issues.some((i) => !i.startsWith('(참고)'));
  if (bad) wrong += 1;
  console.log(`${run}회 ${name}: ${bad ? '다름' : '일치'} (${((Date.now() - started) / 1000).toFixed(1)}초${cost ? `, API 환산 $${cost.toFixed(4)}` : ''})`);
  for (const issue of issues) console.log(`   ${issue}`);
  return Date.now() - started;
}

for (let run = 1; run <= times; run += 1) {
  if (engine === 'claude') {
    await Promise.all(Object.entries(expected).map(([name, answer]) => checkOne(run, name, answer)));
  } else {
    // 무료 등급의 분당 한도에 걸리지 않게 하나씩 간격을 두고 보낸다
    for (const [name, answer] of Object.entries(expected)) {
      await setTimeout(Math.max(0, GAP_MS - await checkOne(run, name, answer)));
    }
  }
}
process.exitCode = wrong > 0 ? 1 : 0;
