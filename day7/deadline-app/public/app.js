// 화면 담당. 마감은 이 브라우저(localStorage)에 저장하고, 추천은 서버 함수(/api/recommend)에 요청한다.
import { dDayLabel, daysLeft, sortDeadlines, todayInKorea } from './deadlines.js';

const STORE_KEY = 'deadline-app:v1';
const CACHE_KEY = 'deadline-app:recommend';
const $ = (id) => document.getElementById(id);

let deadlines = loadDeadlines();
let picks = []; // AI 추천 [{ id, reason }]

function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function sampleDeadlines() {
  const today = todayInKorea();
  return [
    { id: 1, subject: '자료구조', title: '이진 트리 과제', due: addDays(today, 1), size: '보통', memo: '', done: false },
    { id: 2, subject: '영어회화', title: '발표 대본 쓰기', due: addDays(today, 6), size: '작음', memo: '', done: false },
    { id: 3, subject: '데이터베이스', title: '팀 프로젝트 보고서', due: addDays(today, 3), size: '큼', memo: '', done: false },
    { id: 4, subject: '선형대수', title: '5장 연습문제', due: today, size: '작음', memo: '', done: false },
    { id: 5, subject: '운영체제', title: '기말 정리 노트', due: addDays(today, 10), size: '큼', memo: '', done: false },
  ];
}

function loadDeadlines() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (Array.isArray(saved)) return saved;
  } catch { /* 저장된 값이 깨졌으면 예시로 시작한다 */ }
  return sampleDeadlines();
}

function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify(deadlines));
}

/** 목록이 바뀌면 예전 추천은 맞지 않으므로 지운다 */
function changeDeadlines(next) {
  deadlines = next;
  picks = [];
  showStatus('');
  save();
  render();
}

function showStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text; // innerHTML을 쓰지 않아 입력한 글이 코드로 실행되지 않는다
  return node;
}

function makeCard(item, today) {
  const rank = picks.findIndex((p) => p.id === item.id);
  const card = make('li', `card${item.done ? ' done' : ''}${rank >= 0 ? ' picked' : ''}`);

  const check = make('input');
  check.type = 'checkbox';
  check.checked = item.done;
  check.setAttribute('aria-label', `${item.title} 완료`);
  check.addEventListener('change', () =>
    changeDeadlines(deadlines.map((d) => (d.id === item.id ? { ...d, done: check.checked } : d))));

  const title = make('div', 'title', item.title);
  const memo = item.memo ? ` · ${item.memo}` : '';
  title.append(make('span', 'meta', `${item.subject} · ${item.due} · 분량 ${item.size}${memo}`));

  const late = !item.done && daysLeft(item.due, today) <= 0;
  const dday = make('span', `dday${late ? ' late' : ''}`, dDayLabel(item.due, today));

  const remove = make('button', 'remove', '삭제');
  remove.type = 'button';
  remove.setAttribute('aria-label', `${item.title} 삭제`);
  remove.addEventListener('click', () => {
    if (confirm(`'${item.title}' 마감을 삭제할까요?`)) changeDeadlines(deadlines.filter((d) => d.id !== item.id));
  });

  card.append(check, title, dday, remove);
  if (rank >= 0) card.append(make('p', 'reason', `AI 추천 ${rank + 1}순위: ${picks[rank].reason}`));
  return card;
}

function render() {
  const today = todayInKorea();
  const open = sortDeadlines(deadlines.filter((d) => !d.done));
  const done = sortDeadlines(deadlines.filter((d) => d.done));
  $('list').replaceChildren(...[...open, ...done].map((d) => makeCard(d, today)));
  $('summary').textContent = `${today} · 남은 마감 ${open.length}개`;
  $('empty').hidden = open.length > 0;
}

/** 같은 날 같은 목록이면 저장해 둔 추천을 다시 써서 API 호출을 줄인다 */
function readCache(key) {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY));
    return cached?.key === key ? cached.picks : null;
  } catch { return null; }
}

async function requestPicks(body) {
  let res;
  try {
    res = await fetch('/api/recommend', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(35_000),
    });
  } catch {
    throw new Error('서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.picks)) {
    throw new Error(data.error ?? '추천을 만들지 못했어요. 잠시 뒤에 다시 시도해 주세요.');
  }
  data.trace?.forEach((line) => console.log(line)); // AI가 도구를 쓴 기록
  return data.picks;
}

async function onRecommend() {
  const button = $('recommend');
  if (button.disabled) return;
  // 메모와 완료한 항목은 보내지 않는다
  const open = deadlines.filter((d) => !d.done).map(({ id, subject, title, due, size }) => ({ id, subject, title, due, size }));
  if (open.length === 0) return showStatus('남은 마감이 없어요. 먼저 마감을 추가해 주세요.', true);

  const body = JSON.stringify({ deadlines: open });
  const cacheKey = `${todayInKorea()} ${body}`;
  const listAtStart = deadlines;
  button.disabled = true; // 연속 클릭 방지
  showStatus('AI가 마감 목록을 살펴보는 중이에요…');
  try {
    const cached = readCache(cacheKey);
    const result = cached ?? await requestPicks(body);
    if (!cached) sessionStorage.setItem(CACHE_KEY, JSON.stringify({ key: cacheKey, picks: result }));
    if (deadlines !== listAtStart) return showStatus('그사이 목록이 바뀌었어요. 추천을 다시 눌러 주세요.');
    picks = result;
    render();
    showStatus(cached ? `목록이 그대로라 이전 추천 ${picks.length}개를 다시 보여 드려요.` : `먼저 할 일 ${picks.length}개를 골랐어요.`);
  } catch (err) {
    showStatus(err.message, true);
  } finally {
    button.disabled = false;
  }
}

$('recommend').addEventListener('click', onRecommend);
$('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(event.target));
  const subject = input.subject.trim();
  const title = input.title.trim();
  if (!subject || !title) return showStatus('과목과 할 일을 입력해 주세요.', true);
  const id = Math.max(0, ...deadlines.map((d) => d.id)) + 1;
  changeDeadlines([...deadlines, { id, subject, title, due: input.due, size: input.size, memo: input.memo.trim(), done: false }]);
  event.target.reset();
});
render();
