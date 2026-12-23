const $ = (id) => document.getElementById(id);
const MAX_POSTINGS = 5;
const TONE = { '지원 추천': 'ok', '확인 후 지원': 'check', '준비 필요': 'red', '충족': 'ok', '확인 필요': 'check', '부족': 'red' };
const ORDER = ['지원 추천', '확인 후 지원', '준비 필요', null];
const LABEL = { ok: '근거 있음', check: '확인', red: '근거 없음', write: '직접 쓰기' };

let samples = [];
let results = [];
let draft = null; // { id, paragraphs }

/** 요소를 만든다. 글은 항상 글자 그대로 넣어 HTML로 실행되지 않게 한다 */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key in node) node[key] = value; else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

async function request(path, body) {
  let res;
  try {
    res = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('서버에 연결하지 못했습니다. npm start가 실행 중인지 확인하세요.');
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

function notify(message = '') {
  $('notice').textContent = message;
  $('notice').hidden = !message;
  if (message) $('notice').scrollIntoView({ block: 'center' });
}

/** 버튼을 잠그고 일을 한다. 실패하면 이유를 보여 준다 */
async function busy(button, text, work) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = text;
  notify();
  try { await work(); } catch (error) { notify(error.message); }
  button.disabled = false;
  button.textContent = label;
}

// GitHub README로 카드 만들기
const MARK_TEXT = { ok: 'README에 근거 있음', red: '근거 없음', empty: '비어 있음', write: '직접 쓰기', check: '내가 고침', named: 'AI가 붙인 이름' };

/** 고칠 수 있는 칸 하나. get()으로 지금 값을 읽는다 */
function fieldView(name, { value = '', quote = '', mark = 'empty', note = '' }) {
  const area = el('textarea', { value, rows: 1 });
  const status = el('p');
  const box = el('div', {}, el('label', {}, name, area), status);
  const paint = (now, text) => {
    box.className = `field ${now}`;
    status.textContent = [MARK_TEXT[now], text].filter(Boolean).join(': ');
  };
  area.oninput = () => { fit(area); paint(area.value.trim() ? 'check' : 'empty', ''); };
  paint(mark, mark === 'ok' ? `“${quote}”` : note);
  return { box, get: () => area.value };
}

function showCards(data) {
  const name = fieldView('프로젝트 이름', { value: data.name, mark: 'named', note: '맞는지 확인하세요.' });
  const role = fieldView('내 역할', { mark: 'write', note: '실제로 맡은 일을 적어 주세요. AI 도구와 함께 했다면 그것도 적습니다.' });
  const info = Object.entries(data.info).map(([key, field]) => [key, fieldView(key, field)]);
  let cards = data.cards.map((card) => {
    const title = fieldView('제목', { value: card.title, mark: 'named', note: '맞는지 확인하세요.' });
    const fields = Object.entries(card.fields).map(([key, field]) => [key, fieldView(key, field)]);
    const item = { title, fields };
    item.box = el('div', { className: 'card' }, title.box, ...fields.map(([, f]) => f.box),
      el('div', {}, el('button', {
        type: 'button', className: 'small', textContent: '이 카드 빼기',
        onclick: () => { cards = cards.filter((c) => c !== item); item.box.remove(); },
      })));
    return item;
  });
  const values = (fields) => Object.fromEntries(fields.map(([key, f]) => [key, f.get()]));
  const message = el('p', { className: 'hint' }, data.exists ? '이미 등록한 프로젝트입니다. 저장하면 지금 카드를 바꿉니다.' : 'README와 비교해 틀린 내용을 고친 뒤 승인하세요.');
  message.setAttribute('aria-live', 'polite');
  let confirmed = false;
  const saveButton = el('button', { type: 'button', className: 'primary', textContent: '승인하고 카드 저장' });
  saveButton.onclick = () => busy(saveButton, '저장 중…', async () => {
    const project = { name: name.get(), role: role.get(), info: values(info), cards: cards.map((c) => ({ title: c.title.get(), ...values(c.fields) })) };
    const { saved } = await request('/api/import/save', { id: data.id, project, confirmed });
    if (!saved) {
      confirmed = true;
      message.textContent = '지금 등록된 카드를 이 내용으로 바꿉니다. 바꾸려면 한 번 더 누르세요. 예전 카드는 cache/backup에 남깁니다.';
      return;
    }
    $('cards').replaceChildren(el('p', { textContent: `저장했습니다: experience/${saved}. 다음 분석부터 이 카드를 씁니다.` }));
    await loadInfo();
  });
  $('cards').replaceChildren(
    el('p', {}, el('a', { href: data.url, target: '_blank', rel: 'noopener', textContent: data.url }), data.cached ? ' (저장된 결과)' : '',
      data.cut ? ' README가 길어 앞부분만 읽었습니다.' : ''),
    name.box, role.box, ...info.map(([, f]) => f.box), ...cards.map((c) => c.box),
    el('div', { className: 'actions' }, saveButton, message));
  $('cards').hidden = false;
  $('cards').querySelectorAll('textarea').forEach(fit);
}

$('import').onsubmit = (event) => {
  event.preventDefault();
  busy($('load-repo'), 'README 읽는 중…', async () => showCards(await request('/api/import', { url: $('repo').value })));
};

// 공고 넣기
function addPosting(text = '') {
  if ($('postings').children.length >= MAX_POSTINGS) return notify(`공고는 한 번에 ${MAX_POSTINGS}개까지 넣을 수 있습니다.`);
  const area = el('textarea', { value: text, placeholder: '공고의 자격 요건과 우대 사항이 들어가게 붙여 넣으세요.' });
  area.setAttribute('aria-label', '공고 내용');
  const box = el('div', { className: 'posting' },
    el('div', {}, '공고', el('button', { type: 'button', className: 'small', textContent: '지우기', onclick: () => box.remove() })), area);
  return $('postings').append(box);
}
const titleOf = (text) => text.split('\n').map((l) => l.replace(/^#+\s*/, '').trim()).find(Boolean) ?? '';

async function judgeAll() {
  const texts = [...document.querySelectorAll('.posting textarea')].map((a) => a.value.trim()).filter(Boolean);
  if (texts.length === 0) throw new Error('공고 내용을 넣어 주세요.');
  results = [];
  $('draft').hidden = true;
  const failed = [];
  await Promise.all(texts.map(async (posting) => {
    try {
      results.push({ ...(await request('/api/judge', { title: titleOf(posting), posting })), posting });
      showResults();
    } catch (error) { failed.push(`${titleOf(posting)}: ${error.message}`); }
  }));
  if (failed.length > 0) throw new Error(failed.join(' / '));
  $('results').scrollIntoView({ behavior: 'smooth' });
}

// 결과 보기
function showMissing() {
  const count = new Map();
  for (const { requirements } of results) {
    const names = requirements.filter((r) => r.status === '부족').flatMap((r) => r.parts)
      .filter((p) => p.tech && p.match === '없음').flatMap((p) => p.need.split(/\s*(?:또는|혹은|및|,|\/|·)\s*/)).filter(Boolean);
    for (const name of new Set(names)) count.set(name, (count.get(name) ?? 0) + 1);
  }
  const items = [...count].sort((a, b) => b[1] - a[1]).map(([name, n]) =>
    el('li', { className: n > 1 ? 'common' : '', textContent: `${name} · 공고 ${n}개` }));
  $('missing').replaceChildren(
    el('h3', { textContent: items.length > 0 ? '내 카드에 없는 기술' : '카드에 없는 기술이 나오지 않았습니다' }),
    el('ul', {}, ...items));
}

/** weak: 조건을 직접 채우지는 못하는 관련 경험 */
const evidenceView = (e, weak = false) => {
  const line = el('p', { className: weak ? 'evidence weak' : 'evidence' }, `${weak ? '관련 경험 ' : ''}${e.card} ${e.project}: “${e.quote}” `);
  if (e.source?.startsWith('https://github.com/')) line.append(el('a', { href: e.source, target: '_blank', rel: 'noopener', textContent: 'GitHub 보기' }));
  return line;
};

function answerView(result, r, index) {
  const send = (has) => async () => {
    try {
      Object.assign(result, await request('/api/answer', { id: result.id, index, has }));
      showResults();
    } catch (error) { notify(error.message); }
  };
  const option = (text, has, on) => {
    const button = el('button', { type: 'button', className: 'small', textContent: text, onclick: send(on ? null : has) });
    button.setAttribute('aria-pressed', on);
    return button;
  };
  return el('div', { className: 'answer' }, '이 조건을 갖췄나요?',
    option('네', true, r.answered && r.status === '충족'), option('아니요', false, r.answered && r.status === '부족'));
}

function requirementView(result, r, index) {
  const none = r.parts.filter((p) => p.match === '없음' && !r.personal).map((p) => p.need);
  const seen = new Set();
  const evidence = r.parts.flatMap((p) => p.evidence.map((e) => ({ ...e, weak: r.status === '부족' || p.match !== '직접' })))
    .filter((e) => !seen.has(e.card + e.quote) && seen.add(e.card + e.quote));
  return el('div', { className: 'requirement' },
    el('span', { className: `tag ${TONE[r.status]}`, textContent: r.status }),
    el('div', { className: 'body' },
      el('p', {}, el('span', { className: 'kind', textContent: `${r.kind} ` }), r.requirement),
      el('p', { className: 'kind', textContent: r.answered ? '내가 직접 답했습니다.' : r.reason }),
      ...evidence.slice(0, 2).map((e) => evidenceView(e, e.weak)),
      evidence.length > 2 ? el('details', { className: 'kind' }, el('summary', { textContent: `근거 ${evidence.length - 2}개 더 보기` }), ...evidence.slice(2).map((e) => evidenceView(e, e.weak))) : null,
      none.length > 0 && r.parts.length > 1 ? el('p', { className: 'kind', textContent: `카드에 없는 것: ${none.join(', ')}` }) : null,
      r.status === '확인 필요' || r.answered ? answerView(result, r, index) : null));
}

/** 조건 목록. 펼친 상태를 기억해, 답을 눌러 다시 그려도 접히지 않게 한다 */
function detailsView(result) {
  const count = (status) => result.requirements.filter((r) => r.status === status).length;
  const box = el('details', { open: result.open ?? false },
    el('summary', { textContent: `조건 ${result.requirements.length}개: 충족 ${count('충족')}, 확인 필요 ${count('확인 필요')}, 부족 ${count('부족')}` }),
    ...result.requirements.map((r, i) => requirementView(result, r, i)));
  box.ontoggle = () => { result.open = box.open; };
  return box;
}

function showResults() {
  results.sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict));
  $('results').hidden = false;
  showMissing();
  $('list').replaceChildren(...results.map((result) => {
    const again = el('button', { type: 'button', textContent: '다시 분석' });
    again.onclick = () => busy(again, '분석 중…', async () => {
      Object.assign(result, await request('/api/judge', { title: result.title, posting: result.posting, fresh: true }));
      showResults();
    });
    const write = el('button', { type: 'button', className: 'primary', textContent: '초안 만들기', disabled: !result.complete });
    write.onclick = () => busy(write, '쓰는 중…', () => openDraft(result));
    return el('article', { className: 'result' },
      el('header', {},
        el('span', { className: `tag ${TONE[result.verdict] ?? 'red'}`, textContent: result.verdict ?? '분석이 끝나지 않음' }),
        el('h3', { textContent: result.title }),
        result.cached ? el('span', { className: 'kind', textContent: '저장된 결과' }) : null, again, write),
      detailsView(result));
  }));
}

// 초안 고치기와 승인
async function openDraft(result) {
  const { paragraphs, cached } = await request('/api/draft', { id: result.id });
  draft = { id: result.id, paragraphs };
  $('draft').hidden = false;
  $('draft-title').textContent = `자기소개서 초안: ${result.title}${cached ? ' (저장된 결과)' : ''}`;
  $('paragraphs').replaceChildren(...paragraphs.map((p) =>
    el('div', { className: 'paragraph' }, el('h3', { textContent: p.title }), ...p.sentences.map((s) => sentenceView(p, s)))));
  $('paragraphs').querySelectorAll('textarea').forEach(fit);
  resetSave();
  $('draft-title').focus({ preventScroll: true });
  $('draft').scrollIntoView({ behavior: 'smooth' });
}

const fit = (area) => { area.style.height = 'auto'; area.style.height = `${area.scrollHeight + 2}px`; };

function sentenceView(paragraph, sentence) {
  const area = el('textarea', { value: sentence.text, rows: 1 });
  area.setAttribute('aria-label', '초안 문장');
  const status = el('strong');
  const note = el('span');
  const box = el('div', {}, area,
    el('div', { className: 'meta' }, el('span', {}, status, ' ', note),
      el('button', {
        type: 'button', className: 'small', textContent: '문장 지우기',
        onclick: () => { paragraph.sentences.splice(paragraph.sentences.indexOf(sentence), 1); box.remove(); resetSave(); },
      })),
    sentence.evidence.length > 0 ? el('details', {}, el('summary', { textContent: `근거 ${sentence.evidence.length}개` }), ...sentence.evidence.map((e) => evidenceView(e))) : null);
  const paint = () => {
    box.className = `sentence ${sentence.mark}`;
    status.textContent = LABEL[sentence.mark];
    note.textContent = sentence.note;
  };
  const original = sentence.text;
  let timer;
  area.oninput = () => {
    fit(area);
    sentence.text = area.value;
    sentence.edited = area.value.trim() !== original;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const text = area.value;
      try {
        const { mark, note: message } = await request('/api/check', { id: draft.id, sentence });
        if (text !== area.value) return; // 그사이 또 고쳤으면 다음 검사 결과를 쓴다
        Object.assign(sentence, { mark, note: message });
        paint();
        resetSave();
      } catch (error) { notify(error.message); }
    }, 300);
  };
  paint();
  return box;
}

function resetSave() {
  const marks = draft.paragraphs.flatMap((p) => p.sentences).map((s) => s.mark);
  const count = (mark) => marks.filter((m) => m === mark).length;
  $('summary').textContent = `근거 없는 문장 ${count('red')}개, 직접 쓸 문장 ${count('write')}개`;
  $('save').textContent = '승인하고 저장';
  $('save').dataset.confirmed = '';
}

async function save() {
  const confirmed = $('save').dataset.confirmed === 'yes';
  const { saved, left } = await request('/api/save', { ...draft, confirmed });
  if (saved) {
    resetSave();
    $('summary').textContent = `저장했습니다: drafts/${saved}`;
    return;
  }
  $('summary').textContent = `근거 없는 문장 ${left.red}개, 직접 쓸 문장 ${left.write}개가 남아 있습니다. 그래도 저장하려면 한 번 더 누르세요.`;
  $('save').dataset.confirmed = 'yes';
}

$('add').onclick = () => addPosting();
$('judge').onclick = () => busy($('judge'), '분석 중…', judgeAll);
$('save').onclick = () => {
  $('save').disabled = true;
  notify();
  save().catch((error) => notify(error.message)).finally(() => { $('save').disabled = false; });
};
$('load-samples').onclick = () => { $('postings').replaceChildren(); samples.forEach((text) => addPosting(text)); };

window.onresize = () => document.querySelectorAll('.sentence textarea, .field textarea').forEach(fit);

async function loadInfo() {
  const info = await request('/api/info');
  samples = info.samples;
  $('projects').replaceChildren(...info.projects.map((p) => el('li', { textContent: `${p.name} · 경험 ${p.count}개` })));
  if (info.problems.length > 0) notify(`경험 카드를 고쳐야 합니다: ${info.problems.join(', ')}`);
}

addPosting();
loadInfo().catch((error) => notify(error.message));
