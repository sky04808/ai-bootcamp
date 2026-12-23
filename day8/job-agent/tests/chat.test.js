// 분석 결과에 질문하기. 진짜 AI는 부르지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion, checkPoint, numberJobs, pickNext } from '../lib/chat.js';

const cards = [{ id: 'C1', project: '앱', title: '배포', source: '', text: '배포\n한 일: 서버를 배포함' }];
const jobs = [{
  title: '한들', complete: true,
  requirements: [
    { requirement: 'React 경험', kind: '필수', status: '부족', reason: '없음', parts: [{ need: 'React', tech: true, match: '없음', evidence: [] }] },
    { requirement: '졸업', kind: '필수', status: '충족', answered: true, reason: 'x', parts: [] },
  ],
}];

test('조건에 번호를 붙이고 분류는 코드가 정한 것을 쓴다', () => {
  const [job] = numberJobs(jobs);
  assert.deepEqual([job.verdict, job.conditions.map((c) => c.id), job.conditions[0].missing], ['준비 필요', ['P1-R1', 'P1-R2'], ['React']]);
  assert.equal(job.conditions[1].reason, '지원자 본인이 답함');
  assert.equal(numberJobs([{ ...jobs[0], complete: false }])[0].verdict, '분석이 끝나지 않음');
});

test('없는 조건과 카드에 없는 인용은 근거에서 뺀다', () => {
  const point = checkPoint({ text: ' 답 ', conditions: ['P1-R1', 'P1-R1', 'P9-R9'], evidence: [{ card: 'C1', quote: '서버를 배포함' }, { card: 'C1', quote: '상을 받음' }] }, numberJobs(jobs), cards);
  assert.deepEqual([point.text, point.conditions, point.evidence.length], ['답', [{ title: '한들', requirement: 'React 경험', status: '부족' }], 1]);
  assert.deepEqual(checkPoint({ text: '답' }, numberJobs(jobs), cards), { text: '답', conditions: [], evidence: [] });
});

test('최근 대화만 보내고, 빈 답은 오류로 알린다', async () => {
  let prompt;
  const history = Array.from({ length: 8 }, (_, i) => ({ question: `질문${i}`, answer: '답' }));
  await answerQuestion({ question: '왜?', history, jobs, cards, call: async (input) => { prompt = input.prompt; return { output: { points: [{ text: '답', conditions: [], evidence: [] }] } }; } });
  assert.deepEqual([prompt.includes('질문1'), prompt.includes('질문2')], [false, true]);
  await assert.rejects(answerQuestion({ question: '왜?', jobs, cards, call: async () => ({ output: { points: [] } }) }), /비어/);
});

test('다음 질문은 이미 물은 것과 겹치지 않게 3개까지만 고른다', async () => {
  assert.deepEqual(pickNext(['왜 부족해', ' 뭘 먼저  해? ', '뭘 먼저 해', '', null, '가'.repeat(61), '나?', '다?', '라?'], ['왜 부족해?']), ['뭘 먼저 해?', '나?', '다?']);
  assert.deepEqual(pickNext(undefined, []), []);
  const call = async () => ({ output: { points: [{ text: '답' }], next: ['처음?', '지금?', '다음?'] } });
  assert.deepEqual((await answerQuestion({ question: '지금?', history: [{ question: '처음?', answer: '답' }], jobs, cards, call })).next, ['다음?']);
});
