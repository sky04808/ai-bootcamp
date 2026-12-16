/* 통계: 오늘/이번 주/이번 달, 최근 7일 막대그래프(SVG), 과목 태그별 누적, 연속 공부 일수, 목표 달성률 */
(function () {
  'use strict';
  const SL = window.SL;
  const { util, bus, store } = SL;
  const { el } = util;
  const $ = (id) => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svg(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    if (text != null) node.textContent = text;
    return node;
  }

  const sumRange = (from, to) => {
    let total = 0;
    for (let k = from; k <= to; k = util.addDays(k, 1)) total += store.minutesOn(k);
    return total;
  };

  // 연속 공부 일수: 오늘(아직 안 했으면 어제)부터 거꾸로 순공부 시간이 있는 날을 센다
  function streaks(today) {
    let day = store.minutesOn(today) > 0 ? today : util.addDays(today, -1);
    let current = 0;
    while (store.minutesOn(day) > 0) {
      current++;
      day = util.addDays(day, -1);
    }
    let best = 0;
    let run = 0;
    let prev = null;
    for (const k of store.sortedKeys()) {
      if (store.minutesOn(k) <= 0) continue;
      run = prev && util.diffDays(prev, k) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = k;
    }
    return { current, best: Math.max(best, current) };
  }

  function card(label, value, sub) {
    return el('div', { class: 'card stat-card' }, el('div', { class: 'label' }, label), el('div', { class: 'value' }, value), el('div', { class: 'sub' }, sub));
  }

  function renderCards(today) {
    const weekStart = util.addDays(today, -util.weekdayIndexMon(today));
    const monthStart = `${today.slice(0, 7)}-01`;
    const todayMin = store.minutesOn(today);
    const weekMin = sumRange(weekStart, today);
    const monthMin = sumRange(monthStart, today);
    const weekDays = util.diffDays(weekStart, today) + 1;
    let studiedDays = 0;
    for (let k = monthStart; k <= today; k = util.addDays(k, 1)) if (store.minutesOn(k) > 0) studiedDays++;
    const { current, best } = streaks(today);
    $('stat-cards').replaceChildren(
      card('오늘', util.formatShort(todayMin), `🍅 ${store.pomodoroCount(store.getEntry(today))}회`),
      card('이번 주', util.formatShort(weekMin), `하루 평균 ${util.formatShort(weekMin / weekDays)}`),
      card('이번 달', util.formatShort(monthMin), `공부한 날 ${studiedDays}일`),
      card('연속 공부', `${current}일`, `최장 ${best}일`)
    );
  }

  function renderGoal(today) {
    const goal = store.get().settings.dailyGoalMin;
    const min = store.minutesOn(today);
    const pct = Math.round((min / goal) * 100);
    let hitDays = 0;
    for (let i = 0; i < 7; i++) if (store.minutesOn(util.addDays(today, -i)) >= goal) hitDays++;
    const bar = el('div', { class: 'goal-bar big', role: 'progressbar', 'aria-label': '오늘 목표 달성률', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.min(100, pct)) });
    bar.append(el('div', { class: 'goal-fill', style: `width:${Math.min(100, pct)}%` }));
    $('goal-detail').replaceChildren(
      el('div', { class: 'goal-big' }, `${pct}%`),
      bar,
      el('p', {}, `오늘 ${util.formatMinutes(min)} / 목표 ${util.formatMinutes(goal)} — `, min >= goal ? '목표 달성! 🎉' : `${util.formatMinutes(goal - min)} 남았어요`),
      el('p', { class: 'muted small' }, `최근 7일 중 목표 달성 ${hitDays}일 · `, el('a', { href: '#settings' }, '목표 바꾸기'))
    );
  }

  function renderWeekChart(today) {
    const goal = store.get().settings.dailyGoalMin;
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const key = util.addDays(today, -i);
      days.push({ key, min: store.minutesOn(key) });
    }
    const W = 560;
    const H = 250;
    const top = 26;
    const bottom = 44;
    const plotH = H - top - bottom;
    const max = Math.max(goal, ...days.map((d) => d.min)) * 1.1;
    const slot = W / 7;
    const barW = Math.min(46, slot * 0.6);
    const y = (min) => top + plotH - (min / max) * plotH;

    const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-labelledby': 'week-chart-desc' });
    const desc = days.map((d) => `${util.weekday(d.key)} ${util.formatMinutes(d.min)}`).join(', ');
    chart.append(svg('title', { id: 'week-chart-desc' }, `최근 7일 순공부 시간: ${desc}`));
    chart.append(svg('line', { x1: 0, x2: W, y1: top + plotH, y2: top + plotH, stroke: 'currentColor', 'stroke-opacity': '0.15' }));
    days.forEach((d, i) => {
      const cx = slot * i + slot / 2;
      const h = Math.max(d.min ? 3 : 2, (d.min / max) * plotH);
      const cls = ['bar', d.key === today ? 'today' : '', d.min ? '' : 'zero'].join(' ').trim();
      chart.append(svg('rect', { class: cls, x: cx - barW / 2, y: top + plotH - h, width: barW, height: h, rx: 5 }));
      if (d.min) chart.append(svg('text', { class: 'val', x: cx, y: top + plotH - h - 7, 'text-anchor': 'middle' }, util.formatShort(d.min)));
      chart.append(svg('text', { x: cx, y: H - bottom + 18, 'text-anchor': 'middle' }, d.key === today ? '오늘' : util.weekday(d.key)));
      chart.append(svg('text', { x: cx, y: H - bottom + 34, 'text-anchor': 'middle' }, `${Number(d.key.slice(5, 7))}/${Number(d.key.slice(8))}`));
    });
    const gy = y(goal);
    chart.append(svg('line', { class: 'goal-line', x1: 0, x2: W, y1: gy, y2: gy }));
    chart.append(svg('text', { x: 4, y: gy - 6, 'text-anchor': 'start' }, `목표 ${util.formatShort(goal)}`));
    $('week-chart').replaceChildren(chart);
  }

  function renderTags() {
    const totals = new Map();
    for (const key of store.sortedKeys()) {
      for (const s of store.getEntry(key).sessions) {
        const tag = s.tag.trim() || '태그 없음';
        totals.set(tag, (totals.get(tag) || 0) + s.minutes);
      }
    }
    const rows = [...totals].sort((a, b) => b[1] - a[1]);
    const max = rows.length ? rows[0][1] : 1;
    $('tag-bars').replaceChildren(
      ...(rows.length
        ? rows.map(([tag, min]) => {
            const track = el('div', { class: 't-track', 'aria-hidden': 'true' });
            track.append(el('div', { class: 't-fill', style: `width:${Math.max(2, (min / max) * 100)}%` }));
            return el('li', {}, el('span', { class: 't-name', title: tag }, tag), track, el('span', { class: 't-val' }, util.formatShort(min)));
          })
        : [el('li', { class: 'empty' }, '타이머나 수동 기록에 과목 태그를 붙이면 여기에 모여요.')])
    );
  }

  function render() {
    const today = util.todayKey();
    renderCards(today);
    renderGoal(today);
    renderWeekChart(today);
    renderTags();
  }

  const isVisible = () => !$('view-stats').hidden;

  function init() {
    bus.on('view-shown', (name) => name === 'stats' && render());
    for (const ev of ['entries-changed', 'data-replaced', 'settings-changed', 'day-changed']) {
      bus.on(ev, () => isVisible() && render());
    }
  }

  SL.stats = { init, render, streaks };
})();
