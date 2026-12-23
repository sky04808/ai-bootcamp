import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkSentence, draftToText, saveDraft, writeDraft } from '../lib/draft.js';

const cards = [{ id: 'A1', project: '앱', source: '', title: '정제', text: '정제\n한 일: 레시피 1,156개 중 1,151개를 변환함' }];
const quote = [{ card: 'A1', quote: '1,151개를 변환함' }];
const mark = (sentence, missing) => checkSentence({ kind: '경험', evidence: quote, ...sentence }, cards, missing).mark;

test('카드에 있는 근거와 숫자만 통과한다', () => {
  assert.equal(mark({ text: '레시피 1151개를 변환했습니다.' }), 'ok');
  assert.equal(mark({ text: '레시피 2,000개를 변환했습니다.' }), 'red');
  assert.equal(mark({ text: '레시피를 변환했습니다.', evidence: [] }), 'red');
  assert.equal(mark({ text: '레시피를 변환했습니다.', evidence: [{ card: 'A1', quote: '없는 말' }] }), 'red');
});

test('카드에 없는 기술이 나오면 연결 문장이어도 표시한다', () => {
  assert.equal(mark({ text: 'react로 화면을 만들었습니다.' }, ['React']), 'red');
  assert.equal(mark({ text: 'React로 기여하겠습니다.', kind: '연결', evidence: [] }, ['React']), 'red');
});

test('연결 문장은 확인, 대괄호가 있는 문장은 직접 쓰기로 표시한다', () => {
  assert.equal(mark({ text: '이 경험을 살리겠습니다.', kind: '연결', evidence: [] }), 'check');
  assert.equal(mark({ text: '[계기를 적어 주세요]', kind: '경험' }), 'write');
});

test('판단에서 없다고 나온 기술을 초안 확인에 넘기고, 빈 초안은 거절한다', async () => {
  const requirements = [{ requirement: 'React', kind: '필수', status: '부족', reason: '', parts: [{ need: 'React', tech: true, match: '없음' }] }];
  const answer = (paragraphs) => async () => ({ output: { paragraphs }, cost: 0 });
  const base = { posting: '공고', requirements, cards };
  const draft = await writeDraft({ ...base, call: answer([{ title: '경험', sentences: [{ text: 'React를 썼습니다.', kind: '경험', evidence: quote }] }]) });
  assert.equal(draft.paragraphs[0].sentences[0].mark, 'red');
  assert.match(draftToText(draft), /## 경험\nReact를 썼습니다\./);
  await assert.rejects(writeDraft({ ...base, call: answer([]) }));
});

test('저장할 때 폴더 밖으로 나가지 않고, 같은 이름이면 덮어쓰지 않는다', async () => {
  const folder = pathToFileURL(join(await mkdtemp(join(tmpdir(), 'draft-')), 'drafts/'));
  const now = new Date('2026-12-23T01:02:03Z');
  const file = await saveDraft(folder, '../../한들 소프트', '내용', now);
  assert.equal(file, '한들_소프트_20261223_100203.md');
  assert.equal(await readFile(new URL(encodeURIComponent(file), folder), 'utf8'), '내용');
  await assert.rejects(saveDraft(folder, '../../한들 소프트', '다른 내용', now), { code: 'EEXIST' });
});
