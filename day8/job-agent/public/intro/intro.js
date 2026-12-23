// 소개 페이지에만 있는 움직임. 스크롤한 만큼 형광펜을 긋고, 공고의 조건에서 내 카드의 근거까지 선을 잇는다.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (selector, from = document) => from.querySelector(selector);
const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
const match = $('#match');
const draft = $('#draft');
const close = $('#close');
const STEPS = 5;

// 움직임을 줄이도록 설정한 사람에게는 완성된 장면을 짧게 보여 준다
if (calm) for (const act of [match, draft, close]) act.dataset.scSpan = '1.25';
// 휴대폰 첫 화면은 좁아서, 종이가 글을 덮지 않을 만큼만 움직인다
if (innerWidth <= 800) { $('.sheet.back').dataset.scParallax = '-0.3'; $('.pen').dataset.scParallax = '0.2'; }
ScrollCraft.mount(document.body);

const clamp = (value) => Math.min(1, Math.max(0, value));
/** p가 from에서 to로 가는 동안 0에서 1로 바뀌는 값 */
const part = (p, from, to) => clamp((p - from) / (to - from));
const progress = (act) => {
  const box = act.getBoundingClientRect();
  return clamp(-box.top / Math.max(box.height - innerHeight, 1));
};
const set = (node, name, value) => node.style.setProperty(name, value.toFixed(3));

// 조건과 근거를 잇는 선
const svg = $('.threads');
const make = (tag, loose) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (loose) node.setAttribute('class', 'loose');
  svg.append(node);
  return node;
};
const steps = $$('[data-step]').map((row, index) => {
  const answer = $(`[data-answer="${index}"]`);
  const loose = index === STEPS - 1; // 부족: 이어질 곳이 없는 선
  return { row, answer, loose, path: answer || loose ? make('path', loose) : null, dot: answer || loose ? make('circle', loose) : null };
});
const says = $$('[data-say]');

function drawThreads() {
  const stage = svg.getBoundingClientRect();
  const narrow = innerWidth <= 800;
  svg.setAttribute('viewBox', `0 0 ${stage.width} ${stage.height}`);
  for (const { row, answer, path, dot } of steps) {
    if (!path) continue;
    const tag = $('b', row).getBoundingClientRect();
    const quote = answer && $('.hl', answer).getClientRects()[0];
    const from = narrow ? [tag.left + tag.width / 2 - stage.left, tag.bottom - stage.top + 2] : [tag.right - stage.left + 8, tag.top + tag.height / 2 - stage.top];
    let to;
    if (!quote) to = narrow ? [from[0] - 40, stage.height * 0.64] : [stage.width * 0.5 + 90, from[1] + 46];
    else to = narrow ? [quote.left - stage.left + Math.min(quote.width, 200), quote.top - stage.top - 3] : [quote.left - stage.left - 12, quote.top + quote.height / 2 - stage.top];
    const middle = narrow ? (from[1] + to[1]) / 2 : (from[0] + to[0]) / 2;
    path.setAttribute('d', narrow
      ? `M${from}C${from[0]},${middle} ${to[0]},${middle} ${to}`
      : `M${from}C${middle},${from[1]} ${middle},${to[1]} ${to}`);
    path.length = path.getTotalLength();
    path.style.strokeDasharray = path.length;
    dot.setAttribute('r', 6);
  }
}

function paintMatch(p) {
  const narrow = innerWidth <= 800;
  steps.forEach(({ row, answer, path, dot }, index) => {
    const start = 0.03 + index * 0.165;
    const at = (from, to) => part(p, start + from * 0.165, start + to * 0.165);
    const drawn = at(0.28, 0.66);
    set(row, '--on', at(0, 0.12));
    set($('.hl', row), '--m', at(0.04, 0.34));
    set($('b', row), '--tag', at(0.72, 0.86));
    const next = index === STEPS - 1 ? 1 : 1 - part(p, start + 0.165, start + 0.19);
    if (answer) {
      set(answer, '--on', at(0.4, 0.62));
      set(answer, '--only', Math.min(at(0.2, 0.4), next));
      set($('.hl', answer), '--m', at(0.6, 0.84));
    }
    if (path) {
      const tip = path.getPointAtLength(path.length * drawn);
      path.style.strokeDashoffset = path.length * (1 - drawn);
      dot.setAttribute('cx', tip.x);
      dot.setAttribute('cy', tip.y);
      // 지나간 선은 흐리게 남겨 지금 잇는 선이 보이게 한다
      const shown = drawn === 0 ? 0 : narrow ? next : 0.3 + 0.7 * next;
      path.style.opacity = shown;
      dot.style.opacity = shown;
    }
    set(says[index], '--m', Math.min(at(0.1, 0.3), 1 - part(p, start + 0.155, start + 0.175)));
  });
  // 휴대폰에서는 근거 카드 자리에 근거가 없는 이유를 보여 준다
  for (const node of $$('[data-none]')) {
    const start = 0.03 + Number(node.dataset.none) * 0.165;
    const last = Number(node.dataset.none) === STEPS - 1;
    set(node, '--only', Math.min(part(p, start + 0.05, start + 0.09), last ? 1 : 1 - part(p, start + 0.165, start + 0.19)));
  }
  set(says[STEPS], '--m', part(p, 0.875, 0.92));
}

function paintDraft(p) {
  $$('.letter p:not(.fine)').forEach((line, index) => {
    const start = 0.04 + index * 0.27;
    set($('.hl', line), '--m', part(p, start, start + 0.2));
    set($('small', line), '--tag', part(p, start + 0.17, start + 0.25));
  });
}

let waiting = false;
function paint() {
  waiting = false;
  paintMatch(calm ? 1 : progress(match));
  paintDraft(calm ? 1 : progress(draft));
  set($('.wipe'), '--m', calm ? 1 : part(progress(close), 0.05, 0.75));
}
const ask = () => { if (!waiting) { waiting = true; requestAnimationFrame(paint); } };
const layout = () => { drawThreads(); paint(); };
addEventListener('scroll', ask, { passive: true });
addEventListener('resize', layout);
layout();
document.fonts.ready.then(layout);
