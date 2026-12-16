/* 기록 보기: 날짜별 일지 목록, 달력(잔디), 검색. 누르면 그 날짜 일지로 이동 */
(function () {
  'use strict';
  const SL = window.SL;
  const { util, bus, store } = SL;
  const { el } = util;
  const $ = (id) => document.getElementById(id);
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];

  let month = util.todayKey().slice(0, 7); // 'YYYY-MM'

  // 하루 목표 대비 공부 시간 → 색 진하기 0~4
  function level(min) {
    if (!min) return 0;
    const goal = store.get().settings.dailyGoalMin;
    return Math.min(4, Math.max(1, Math.ceil((min / goal) * 4)));
  }

  function shiftMonth(n) {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    month = d.toISOString().slice(0, 7);
    renderCalendar();
  }

  function renderCalendar() {
    const [y, m] = month.split('-').map(Number);
    $('h-cal').textContent = `${y}년 ${m}월`;
    const first = `${month}-01`;
    const lead = DOW.indexOf(util.weekday(first));
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const today = util.todayKey();
    const cells = DOW.map((d) => el('div', { class: 'dow', 'aria-hidden': 'true' }, d));
    for (let i = 0; i < lead; i++) cells.push(el('div', { class: 'day blank', 'aria-hidden': 'true' }));
    for (let d = 1; d <= days; d++) {
      const key = `${month}-${String(d).padStart(2, '0')}`;
      const entry = store.getEntry(key);
      const min = store.totalMinutes(entry);
      const label = `${util.formatDateLabel(key)} · 순공부 ${util.formatMinutes(min)}${entry ? ' · 일지 있음' : ''}`;
      const cls = ['day', `lv${level(min)}`];
      if (entry) cls.push('has-entry');
      if (key === today) cls.push('today');
      cells.push(
        el('button', { type: 'button', class: cls.join(' '), title: label, 'aria-label': label, onclick: () => SL.app.openDate(key) }, String(d))
      );
    }
    $('calendar').replaceChildren(...cells);
  }

  // 검색 대상 텍스트 (주제·내용·과목 태그)
  function fields(e) {
    return [
      ['주제', e.topic],
      ...e.done.map((d) => ['한 일', `${d.text} ${d.tag}`]),
      ['배운 점', e.learned],
      ...e.plans.map((p) => ['계획', `${p.text} ${p.due}`]),
      ['느낀 점', e.reflection],
      ...e.sessions.map((s) => ['공부 기록', `${s.label} ${s.tag}`]),
    ];
  }

  // 검색어를 <mark>로 감싼 노드 목록
  function highlight(text, q) {
    if (!q) return [text];
    const out = [];
    const lower = text.toLowerCase();
    let i = 0;
    let j;
    while ((j = lower.indexOf(q, i)) !== -1) {
      out.push(text.slice(i, j), el('mark', {}, text.slice(j, j + q.length)));
      i = j + q.length;
    }
    out.push(text.slice(i));
    return out;
  }

  function snippet(text, q) {
    const flat = text.replace(/\s+/g, ' ');
    const at = flat.toLowerCase().indexOf(q);
    const from = Math.max(0, at - 20);
    return (from > 0 ? '…' : '') + flat.slice(from, at + q.length + 40) + (at + q.length + 40 < flat.length ? '…' : '');
  }

  function renderList() {
    const q = $('history-search').value.trim().toLowerCase();
    const keys = store.sortedKeys().reverse();
    const rows = [];
    for (const key of keys) {
      const e = store.getEntry(key);
      const hit = q ? fields(e).find(([, text]) => text.toLowerCase().includes(q)) : null;
      if (q && !hit) continue;
      const min = store.totalMinutes(e);
      const { done, total } = store.planProgress(e);
      const topic = e.topic.trim();
      rows.push(
        el(
          'li',
          {},
          el(
            'button',
            { type: 'button', class: 'history-item', onclick: () => SL.app.openDate(key) },
            el('span', { class: 'h-date' }, util.formatDateLabel(key)),
            el('span', { class: 'h-topic' }, topic ? highlight(topic, q) : el('span', { class: 'muted' }, '(주제 없음)')),
            el(
              'span',
              { class: 'h-meta' },
              el('span', {}, '⏱ ', el('strong', {}, util.formatShort(min))),
              el('span', {}, total ? `계획 ${done}/${total} (${Math.round((done / total) * 100)}%)` : '계획 없음')
            ),
            hit && hit[0] !== '주제'
              ? el('span', { class: 'h-snip' }, `${hit[0]}: `, highlight(snippet(hit[1], q), q))
              : null
          )
        )
      );
    }
    $('history-count').textContent = q ? `${rows.length}건 찾음 / 전체 ${keys.length}건` : `전체 ${keys.length}건`;
    $('history-list').replaceChildren(
      ...(rows.length ? rows : [el('li', { class: 'empty' }, q ? '검색 결과가 없어요.' : '아직 일지가 없어요.')])
    );
  }

  function render() {
    renderCalendar();
    renderList();
  }

  const isVisible = () => !$('view-history').hidden;

  function init() {
    $('cal-prev').addEventListener('click', () => shiftMonth(-1));
    $('cal-next').addEventListener('click', () => shiftMonth(1));
    $('history-search').addEventListener('input', renderList);
    bus.on('view-shown', (name) => name === 'history' && render());
    for (const ev of ['entries-changed', 'data-replaced', 'settings-changed', 'day-changed']) {
      bus.on(ev, () => isVisible() && render());
    }
  }

  SL.history = { init, render };
})();
