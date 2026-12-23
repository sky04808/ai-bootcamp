const $ = (id) => document.getElementById(id);
const MAX_POSTINGS = 5;
const TONE = { '지원 추천': 'ok', '확인 후 지원': 'check', '준비 필요': 'red', '충족': 'ok', '확인 필요': 'check', '부족': 'red' };
const ORDER = ['지원 추천', '확인 후 지원', '준비 필요', null];
const LABEL = { ok: '근거 있음', check: '확인', red: '근거 없음', write: '직접 쓰기' };

let samples = [];
let results = [];
let draft = null; // { id, paragraphs, basis, dirty, warned }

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

// 등록된 내 프로젝트
function projectView(project, on) {
  const count = Math.max(project.cards.length - 1, 0); // 첫 카드는 프로젝트 정보다
  const button = el('button', { type: 'button', className: 'small', textContent: on ? '빼기' : '다시 넣기' });
  button.setAttribute('aria-label', `${project.name} ${button.textContent}`);
  const warning = el('p', { className: 'hint' });
  warning.setAttribute('role', 'status');
  let confirmed = false;
  button.onclick = () => busy(button, '옮기는 중…', async () => {
    const { file, same } = await request('/api/project', { file: project.file, on: !on, confirmed });
    if (!file) {
      confirmed = true;
      warning.textContent = `같은 저장소의 "${same}"이(가) 등록돼 있습니다. 서로 바꾸려면 한 번 더 누르세요.`;
      return;
    }
    await loadInfo();
    if (results.length > 0) notify('프로젝트가 바뀌었습니다. 지금 보이는 결과는 바꾸기 전의 것이니 다시 분석하세요.');
    else $('projects-title').focus();
  });
  const remove = on ? null : el('button', { type: 'button', className: 'small danger', textContent: '완전히 지우기' });
  remove?.setAttribute('aria-label', `${project.name} 완전히 지우기`);
  let sure = false;
  if (remove) remove.onclick = async () => {
    if (!sure) {
      sure = true;
      remove.textContent = '정말 지우기';
      remove.setAttribute('aria-label', `${project.name} 정말 지우기`);
      warning.textContent = `${project.file} 파일을 지웁니다. 되돌릴 수 없습니다. 지우려면 한 번 더 누르세요.`;
      return;
    }
    await busy(remove, '지우는 중…', async () => {
      await request('/api/project/delete', { file: project.file, confirmed: true });
      await loadInfo();
      $('projects-title').focus();
    });
  };
  return el('li', {},
    el('details', {},
      el('summary', {}, el('strong', { textContent: project.name }), el('span', { className: 'kind', textContent: ` 경험 ${count}개 · ${project.state || '상태 없음'}${project.approved ? '' : ' (분석에 쓰지 않음)'}${on ? '' : ` · ${project.file}`}` })),
      ...project.cards.map((card) => el('div', { className: 'item' }, ...card.text.split('\n').map((text, i) =>
        (i === 0 ? el('strong', { textContent: card.id.endsWith('0') ? text : `${card.id}. ${text}` }) : el('p', { textContent: text })))))),
    button, remove, warning);
}

// GitHub README로 카드 만들기
const MARK_TEXT = { ok: 'README에 근거 있음', red: '근거 없음', empty: '비어 있음', write: '직접 쓰기', check: '내가 고침', named: 'AI가 붙인 이름' };

/** 고칠 수 있는 칸 하나. get()으로 지금 값을 읽는다 */
function fieldView(name, { value = '', quote = '', mark = 'empty', note = '', file = '' }) {
  const area = el('textarea', { value, rows: 1 });
  const status = el('p');
  const box = el('div', {}, el('label', {}, name, area), status);
  const paint = (now, text) => {
    box.className = `field ${now}`;
    status.textContent = [now === 'ok' && file ? `코드에 근거 있음 (${file})` : MARK_TEXT[now], text].filter(Boolean).join(': ');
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
  const message = el('p', { className: 'hint' }, data.exists ? '이미 등록한 프로젝트입니다. 저장하면 지금 카드를 바꿉니다.' : data.files.length > 0 ? '틀린 내용을 고친 뒤 승인하세요. 코드에 있어도 내가 하지 않은 일이면 그 카드를 빼세요.' : 'README와 비교해 틀린 내용을 고친 뒤 승인하세요.');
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
    $('cards').replaceChildren(el('p', { textContent: `저장했습니다: experience/${saved}. '등록된 내 프로젝트'에 들어갔고, 다음 분석부터 씁니다.${results.length > 0 ? ' 지금 보이는 결과는 저장하기 전의 것이니 다시 분석하세요.' : ''}` }),
      el('a', { href: '#top', textContent: '공고 넣으러 가기' }));
    await loadInfo();
  });
  $('cards').replaceChildren(
    el('p', {}, el('a', { href: data.url, target: '_blank', rel: 'noopener', textContent: data.url }), data.cached ? ' (저장된 결과)' : '',
      data.cut ? ' README가 길어 앞부분만 읽었습니다.' : ''),
    data.files.length > 0 ? el('details', { className: 'kind' }, el('summary', { textContent: `함께 읽은 코드 ${data.files.length}개` }),
      ...data.files.map((f) => el('p', { textContent: `${f.path}${f.cut ? ' (앞부분만)' : ''}` }))) : null,
    name.box, role.box, ...info.map(([, f]) => f.box), ...cards.map((c) => c.box),
    el('div', { className: 'actions' }, saveButton, message));
  $('cards').hidden = false;
  $('cards').querySelectorAll('textarea').forEach(fit);
  $('cards').scrollIntoView({ behavior: 'smooth' });
}

$('import').onsubmit = (event) => {
  event.preventDefault();
  const code = $('read-code').checked;
  busy($('load-repo'), code ? '코드 읽는 중…' : 'README 읽는 중…', async () => showCards(await request('/api/import', { url: $('repo').value, code })));
};

// 링크와 캡처를 글로 바꿔 공고 칸에 넣기
const SLICE = 1500;   // 긴 캡처를 자르는 높이. 한 장이 너무 길면 글자가 뭉개진다
const OVERLAP = 100;  // 잘린 줄을 놓치지 않게 겹치는 높이
const MAX_SLICES = 10;

async function sliceImage(file) {
  let image;
  try { image = await createImageBitmap(file); } catch { throw new Error('열 수 없는 이미지입니다.'); }
  const scale = Math.min(1, 1400 / image.width);
  const [width, height] = [Math.round(image.width * scale), Math.round(image.height * scale)];
  const slices = [];
  for (let top = 0; top === 0 || top + OVERLAP < height; top += SLICE - OVERLAP) {
    const canvas = el('canvas', { width, height: Math.min(SLICE, height - top) });
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; // 투명한 배경이 검게 바뀌지 않게 한다
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, -top, width, height);
    slices.push(canvas.toDataURL('image/jpeg', 0.88));
    if (slices.length > MAX_SLICES) throw new Error('캡처가 너무 깁니다. 자격 요건과 우대 사항이 나온 부분만 올려 주세요.');
  }
  return slices;
}

/** 비어 있는 공고 칸이 있으면 거기에, 없으면 새 칸에 넣는다 */
function fillPosting(text) {
  const empty = [...document.querySelectorAll('.posting textarea')].find((a) => !a.value.trim());
  if (empty) empty.value = text;
  showPosting(empty ?? addPosting(text));
}
function showPosting(area) {
  $('input').hidden = false;
  $('input').scrollIntoView({ behavior: 'smooth' });
  area?.focus({ preventScroll: true });
}
const hasRoom = () => {
  const areas = [...document.querySelectorAll('.posting textarea')];
  if (areas.length >= MAX_POSTINGS && areas.every((a) => a.value.trim())) throw new Error(`공고는 한 번에 ${MAX_POSTINGS}개까지 넣을 수 있습니다.`);
};

const readFiles = (files) => busy($('pick-capture'), '캡처 읽는 중…', async () => {
  hasRoom();
  const images = (await Promise.all([...files].map(sliceImage))).flat();
  if (images.length > MAX_SLICES) throw new Error('캡처가 너무 깁니다. 공고 하나씩 올려 주세요.');
  fillPosting((await request('/api/capture', { images })).text);
});

$('pick-capture').onclick = () => $('capture').click();
$('capture').onchange = () => { const files = [...$('capture').files]; $('capture').value = ''; if (files.length > 0) readFiles(files); };
document.onpaste = (event) => {
  const files = [...event.clipboardData.files].filter((f) => f.type.startsWith('image/'));
  if (files.length === 0 || $('pick-capture').disabled) return;
  event.preventDefault();
  readFiles(files);
};
$('link').onsubmit = (event) => {
  event.preventDefault();
  busy($('load-link'), '읽는 중…', async () => {
    hasRoom();
    const { text, cut, short, closed } = await request('/api/link', { url: $('link-url').value });
    fillPosting(text);
    $('link-url').value = '';
    notify([
      closed && '마감된 공고로 보입니다. 지원할 수 있는지 확인하세요.',
      short && '읽은 내용이 짧습니다. 자격 요건과 우대 사항이 빠졌다면 직접 붙여 넣거나 캡처를 올려 주세요.',
      cut && '공고가 길어 앞부분만 넣었습니다. 자격 요건이 들어 있는지 확인하세요.',
    ].filter(Boolean).join(' '));
  });
};

// 공고 넣기
function addPosting(text = '') {
  if ($('postings').children.length >= MAX_POSTINGS) return void notify(`공고는 한 번에 ${MAX_POSTINGS}개까지 넣을 수 있습니다.`);
  const area = el('textarea', { value: text, placeholder: '공고의 자격 요건과 우대 사항이 들어가게 붙여 넣으세요.' });
  area.setAttribute('aria-label', '공고 내용');
  const box = el('div', { className: 'posting' },
    el('div', {}, '공고', el('button', { type: 'button', className: 'small', textContent: '지우기', onclick: () => box.remove() })), area);
  $('postings').append(box);
  return area;
}
/** 공고가 하나라도 있을 때만 공고 칸을 보여 준다 */
new MutationObserver(() => { $('input').hidden = $('postings').children.length === 0; }).observe($('postings'), { childList: true });
const titleOf = (text) => text.split('\n').map((l) => l.replace(/^#+\s*/, '').trim()).find(Boolean) ?? '';

async function judgeAll() {
  const texts = [...document.querySelectorAll('.posting textarea')].map((a) => a.value.trim()).filter(Boolean);
  if (texts.length === 0) throw new Error('공고 내용을 넣어 주세요.');
  if ($('projects').children.length === 0) throw new Error('등록된 내 프로젝트가 없습니다. 먼저 프로젝트를 추가하세요.');
  keepDraft();
  results = [];
  resetChat();
  $('results').hidden = true; // 예전 결과를 새 결과로 착각하지 않게 한다
  $('draft').hidden = true;
  draft = null;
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
/** "React.js 사용 경험"과 "React"를 같은 기술로 센다 */
const techNames = (need) => need.replace(/\s*등(\s.*)?$/, '').split(/\s*(?:또는|혹은|및|,|\/|·)\s*/)
  .map((name) => name.replace(/(?:[을를]\s*(?:이용|사용|활용)한)?(?:\s*(?:사용|활용|개발|관련|경험|지식|능력|이해))+$/, '').replace(/^(React|Vue)\.?js$/i, '$1').replace(/^React-Native$/i, 'React Native').trim())
  .filter(Boolean);

function showMissing() {
  const count = new Map();
  for (const { requirements } of results) {
    const names = requirements.filter((r) => r.status === '부족').flatMap((r) => r.parts)
      .filter((p) => p.tech && p.match === '없음').flatMap((p) => techNames(p.need));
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
      markOldChat();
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
    el('summary', {}, el('span', { textContent: `조건 ${result.requirements.length}개` }), ...['충족', '확인 필요', '부족'].map((status) =>
      el('span', { className: `count ${TONE[status]}` }, `${status} `, el('b', { textContent: count(status) })))),
    ...result.requirements.map((r, i) => requirementView(result, r, i)));
  box.ontoggle = () => { result.open = box.open; };
  return box;
}

/** 결과마다 하는 일. 하는 중이라는 것을 결과에 적어 두어, 목록을 다시 그려도 버튼이 풀리지 않게 한다 */
function workButton(result, name, text, work, props = {}) {
  const button = el('button', { type: 'button', textContent: result.working === name ? text : name, ...props });
  if (result.working) button.disabled = true;
  button.onclick = async () => {
    result.working = name;
    notify();
    showResults();
    try { await work(); } catch (error) { notify(error.message); }
    result.working = null;
    showResults();
  };
  return button;
}

function showResults() {
  if (results.length === 0) return;
  results.sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict));
  $('results').hidden = false;
  showMissing();
  $('list').replaceChildren(...results.map((result) => {
    const again = workButton(result, '다시 분석', '분석 중…', async () => {
      Object.assign(result, await request('/api/judge', { title: result.title, posting: result.posting, fresh: true }));
      markOldChat();
    });
    const write = workButton(result, '초안 만들기', '쓰는 중…', () => openDraft(result), { className: 'primary', disabled: !result.complete });
    return el('article', { className: 'result' },
      el('header', {},
        el('span', { className: `tag ${TONE[result.verdict] ?? 'red'}`, textContent: result.verdict ?? '분석이 끝나지 않음' }),
        el('h3', { textContent: result.title }),
        result.cached ? el('span', { className: 'kind', textContent: '저장된 결과' }) : null, again, write),
      detailsView(result));
  }));
}

// 결과에 대해 물어보기
const EXAMPLES = ['어디부터 지원하는 게 좋아?', '가장 먼저 채워야 할 부족한 점은?', '내 경험 중 무엇을 강조하면 좋아?'];
let history = []; // 다음 질문에 이어서 보낼 대화

/** 누르면 바로 물어보는 질문 버튼을 보여 준다 */
function showQuestions(questions) {
  $('examples').replaceChildren(...questions.map((text) =>
    el('button', { type: 'button', className: 'small', textContent: text, onclick: () => { if (!$('ask').disabled) ask(text); } })));
  $('examples').hidden = questions.length === 0;
}

function resetChat() {
  history = [];
  $('talk').replaceChildren();
  showQuestions(EXAMPLES);
}

/** 판단이 바뀌면 앞의 답이 맞지 않을 수 있어, 표시를 남기고 대화를 새로 시작한다 */
function markOldChat() {
  if (history.length === 0) return;
  history = [];
  $('talk').append(el('p', { className: 'hint', textContent: '여기까지는 판단이 바뀌기 전의 답입니다. 다시 물어보세요.' }));
  showQuestions(EXAMPLES);
}

function pointView({ text, conditions, evidence }) {
  const count = conditions.length + evidence.length;
  return el('div', { className: 'point' }, el('p', { textContent: text }),
    count === 0 ? el('p', { className: 'kind', textContent: '확인된 근거 없음: AI의 의견이나 안내입니다.' })
      : el('details', {}, el('summary', { textContent: `근거 ${count}개` }),
        ...conditions.map((c) => el('p', { className: 'source' }, el('span', { className: `tag ${TONE[c.status]}`, textContent: c.status }), ` ${c.requirement} (${c.title})`)),
        ...evidence.map((e) => evidenceView(e))));
}

const ask = (question) => busy($('ask'), '답하는 중…', async () => {
  if (!question.trim()) throw new Error('질문을 적어 주세요.');
  const mine = el('p', { className: 'mine', textContent: question });
  $('talk').append(mine);
  $('examples').hidden = true;
  const ids = results.map((r) => r.id);
  try {
    const { points, next } = await request('/api/chat', { ids, question, history });
    if (!mine.isConnected) return; // 그사이 공고를 새로 분석했다
    mine.after(el('div', { className: 'reply' }, ...points.map(pointView)));
    history.push({ question, answer: points.map((p) => p.text).join(' ') });
    $('question').value = '';
    // AI가 고른 질문이 없으면 아직 묻지 않은 예시를 보여 준다
    showQuestions(next.length > 0 ? next : EXAMPLES.filter((q) => !history.some((h) => h.question === q)));
  } catch (error) {
    mine.remove();
    $('question').value = question; // 다시 보낼 수 있게 남긴다
    $('examples').hidden = $('examples').children.length === 0;
    throw error;
  }
});

showQuestions(EXAMPLES);
$('chat').onsubmit = (event) => { event.preventDefault(); if (!$('ask').disabled) ask($('question').value); };

// 초안 고치기와 승인
/** 고친 초안이 저장되지 않았으면 한 번 멈춘다. 다시 누르면 버리고 계속한다 */
function keepDraft() {
  if (!draft?.dirty || draft.warned) return;
  draft.warned = true;
  throw new Error('고친 초안을 아직 저장하지 않았습니다. 버리고 계속하려면 한 번 더 누르세요.');
}

function goToDraft() {
  $('draft-title').focus({ preventScroll: true });
  $('draft').scrollIntoView({ behavior: 'smooth' });
}

async function openDraft(result) {
  const basis = JSON.stringify([result.id, result.requirements.map((r) => r.status)]);
  if (draft?.basis === basis) return goToDraft(); // 이미 열린 초안이면 고친 내용을 그대로 둔다
  keepDraft();
  const { paragraphs, cached } = await request('/api/draft', { id: result.id });
  if (!results.includes(result)) return; // 그사이 공고를 새로 분석했다
  draft = { id: result.id, paragraphs, basis };
  $('draft').hidden = false;
  $('draft-title').textContent = `자기소개서 초안: ${result.title}${cached ? ' (저장된 결과)' : ''}`;
  $('paragraphs').replaceChildren(...paragraphs.map((p) =>
    el('div', { className: 'paragraph' }, el('h3', { textContent: p.title }), ...p.sentences.map((s) => sentenceView(p, s)))));
  $('paragraphs').querySelectorAll('textarea').forEach(fit);
  resetSave();
  goToDraft();
}

const markDirty = () => { draft.dirty = true; draft.warned = false; };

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
        onclick: () => { paragraph.sentences.splice(paragraph.sentences.indexOf(sentence), 1); box.remove(); markDirty(); resetSave(); },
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
    markDirty();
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
  const { saved, left } = await request('/api/save', { id: draft.id, paragraphs: draft.paragraphs, confirmed });
  if (saved) {
    draft.dirty = false;
    resetSave();
    $('summary').textContent = `저장했습니다: drafts/${saved}`;
    return;
  }
  $('summary').textContent = `근거 없는 문장 ${left.red}개, 직접 쓸 문장 ${left.write}개가 남아 있습니다. 그래도 저장하려면 한 번 더 누르세요.`;
  $('save').dataset.confirmed = 'yes';
}

$('add').onclick = () => showPosting([...document.querySelectorAll('.posting textarea')].find((a) => !a.value.trim()) ?? addPosting());
$('judge').onclick = () => busy($('judge'), '분석 중…', judgeAll);
$('save').onclick = () => {
  $('save').disabled = true;
  notify();
  save().catch((error) => notify(error.message)).finally(() => { $('save').disabled = false; });
};
$('load-samples').onclick = () => { $('postings').replaceChildren(); samples.forEach((text) => addPosting(text)); showPosting(); };

window.onresize = () => document.querySelectorAll('.sentence textarea, .field textarea').forEach(fit);

/** 첫 화면: 등록된 프로젝트가 없으면 프로젝트부터, 있으면 공고부터 묻는다 */
function showStart({ projects, off }) {
  const first = projects.length === 0;
  for (const id of ['ask-posting', 'link', 'chips', 'base-box', 'go-mine', 'add-project']) $(id).hidden = first;
  $('ask-project').hidden = !first;
  $('mine').hidden = first && off.length === 0;
  $('lead').textContent = first
    ? 'GitHub 주소를 넣으면 경험 카드 초안을 만듭니다. 한 번 등록하면 다음부터는 공고만 넣으면 됩니다.'
    : '공고의 조건마다 내 프로젝트에서 근거를 찾아 지원할 만한지 알려 드립니다.';
  if (first) $('lead').after($('import-box')); else $('add-project').append($('import-box'));
  $('base').replaceChildren(...projects.map((p) => el('li', {}, el('a', { href: '#mine', textContent: p.name }))));
}

async function loadInfo() {
  const info = await request('/api/info');
  samples = info.samples;
  $('projects').replaceChildren(...info.projects.map((p) => projectView(p, true)));
  $('projects-hint').textContent = info.projects.length > 0
    ? '공고를 분석할 때 이 프로젝트에서 근거를 찾습니다. 이름을 누르면 내용이 보입니다.'
    : '등록된 프로젝트가 없습니다. 위에 GitHub 주소를 넣거나, 빼 둔 프로젝트를 다시 넣으세요.';
  showStart(info);
  $('off').replaceChildren(...info.off.map((p) => projectView(p, false)));
  $('off-title').textContent = `빼 둔 프로젝트 ${info.off.length}개`;
  $('off-box').hidden = info.off.length === 0;
  if (info.problems.length > 0) notify(`경험 카드를 고쳐야 합니다: ${info.problems.join(', ')}`);
}

loadInfo().catch((error) => notify(error.message));
