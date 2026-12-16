/* 오늘의 일지 화면: 입력·자동 저장·날짜 이동·못 한 계획 이월·순공부 시간(수동 보정) */
(function () {
  'use strict';
  const SL = window.SL;
  const { util, bus, store } = SL;
  const { el } = util;
  const $ = (id) => document.getElementById(id);

  let current = util.todayKey(); // 보고 있는 날짜
  let preview = false; // 배운 점 미리보기 여부
  const dismissedCarry = new Set(); // 이번 세션에서 숨긴 이월 안내
  const pending = new Map(); // 입력 중인 자동 저장 대기열

  const entry = () => store.getEntry(current) || store.emptyEntry(current);

  // ── 자동 저장 (입력이 멈추면 저장) ──

  function queueSave(field, apply, delay) {
    const key = current;
    const prev = pending.get(field);
    if (prev) clearTimeout(prev.timer);
    setStatus('저장 중…');
    const job = {
      run() {
        pending.delete(field);
        store.updateEntry(key, apply);
      },
    };
    job.timer = setTimeout(job.run, delay === undefined ? 400 : delay);
    pending.set(field, job);
  }

  function flush() {
    for (const job of [...pending.values()]) {
      clearTimeout(job.timer);
      job.run();
    }
  }

  function setStatus(text, isError) {
    const s = $('save-status');
    s.textContent = text;
    s.classList.toggle('error', !!isError);
  }

  // ── 날짜 ──

  function setDate(key) {
    if (!util.isValidKey(key)) return;
    flush();
    current = key;
    preview = false;
    renderAll();
    bus.emit('date-changed', key);
  }

  function renderDate() {
    const label = $('date-label');
    label.textContent = util.formatDateLabel(current);
    const today = util.todayKey();
    if (current === today) label.append(el('span', { class: 'today-badge' }, '오늘'));
    $('go-today').hidden = current === today;
  }

  // ── 오늘 한 일 ──

  function renderDone() {
    const list = $('done-list');
    const items = entry().done;
    list.replaceChildren(
      ...(items.length ? items.map(doneItem) : [el('li', { class: 'empty' }, '아직 기록이 없어요. 아래에서 추가하세요.')])
    );
  }

  function doneItem(d) {
    const text = el('input', {
      class: 'input item-text',
      value: d.text,
      'aria-label': '공부한 내용',
      oninput: (ev) => queueSave(`done-text-${d.id}`, (e) => setField(e.done, d.id, 'text', ev.target.value)),
      onblur: (ev) => {
        if (!ev.target.value.trim()) removeItem('done', d.id);
      },
    });
    const tag = el('input', {
      class: 'input item-meta',
      value: d.tag,
      list: 'tag-options',
      placeholder: '태그',
      'aria-label': '과목 태그',
      oninput: (ev) => queueSave(`done-tag-${d.id}`, (e) => setField(e.done, d.id, 'tag', ev.target.value.trim())),
    });
    const del = el('button', { type: 'button', class: 'icon-btn del', 'aria-label': '삭제', title: '삭제', onclick: () => removeItem('done', d.id) }, '✕');
    return el('li', {}, text, tag, del);
  }

  function setField(list, id, field, value) {
    const item = list.find((x) => x.id === id);
    if (item) item[field] = value;
  }

  function removeItem(listName, id) {
    flush();
    store.updateEntry(current, (e) => {
      e[listName] = e[listName].filter((x) => x.id !== id);
    });
    if (listName === 'done') renderDone();
    else {
      renderPlans();
      renderCarry();
    }
    updateDatalists();
  }

  // ── 앞으로의 계획 ──

  function renderPlans() {
    const plans = entry().plans;
    $('plan-list').replaceChildren(
      ...(plans.length ? plans.map(planItem) : [el('li', { class: 'empty' }, '할 일을 추가해 보세요.')])
    );
    renderPlanRate();
  }

  function renderPlanRate() {
    const { done, total } = store.planProgress(entry());
    $('plan-rate').textContent = total ? `${done}/${total} 완료 (${Math.round((done / total) * 100)}%)` : '';
  }

  function planItem(p) {
    const li = el('li', { class: p.done ? 'is-done' : '' });
    const check = el('input', {
      type: 'checkbox',
      checked: p.done,
      'aria-label': `완료: ${p.text}`,
      onchange: (ev) => {
        flush();
        store.updateEntry(current, (e) => setField(e.plans, p.id, 'done', ev.target.checked));
        li.classList.toggle('is-done', ev.target.checked);
        renderPlanRate();
        updateDatalists();
      },
    });
    const text = el('input', {
      class: 'input item-text',
      value: p.text,
      'aria-label': '할 일',
      oninput: (ev) => queueSave(`plan-text-${p.id}`, (e) => setField(e.plans, p.id, 'text', ev.target.value)),
      onblur: (ev) => {
        if (!ev.target.value.trim()) removeItem('plans', p.id);
      },
    });
    const due = el('input', {
      class: 'input item-meta',
      value: p.due,
      placeholder: '목표 시기',
      'aria-label': '목표 시기',
      oninput: (ev) => queueSave(`plan-due-${p.id}`, (e) => setField(e.plans, p.id, 'due', ev.target.value.trim())),
    });
    const del = el('button', { type: 'button', class: 'icon-btn del', 'aria-label': '삭제', title: '삭제', onclick: () => removeItem('plans', p.id) }, '✕');
    li.append(check, text);
    if (p.carriedFrom) li.append(el('span', { class: 'carried', title: `${p.carriedFrom.slice(0, 10)}에서 가져옴` }, '↪ 이월'));
    li.append(due, del);
    return li;
  }

  // ── 못 한 계획 이월: 오늘 일지를 열면 직전 일지의 미완료 계획을 보여 준다 ──

  function findCarry() {
    if (current !== util.todayKey() || dismissedCarry.has(current)) return null;
    const keys = store.sortedKeys().filter((k) => k < current);
    for (let i = keys.length - 1; i >= 0; i--) {
      const prev = store.getEntry(keys[i]);
      if (!prev.plans.length) continue;
      const carried = new Set(entry().plans.map((p) => p.carriedFrom).filter(Boolean));
      const plans = prev.plans.filter((p) => !p.done && p.text.trim() && !carried.has(`${prev.date}:${p.id}`));
      return plans.length ? { key: prev.date, plans } : null;
    }
    return null;
  }

  function renderCarry() {
    const box = $('carry-over');
    const carry = findCarry();
    if (!carry) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    const gap = util.diffDays(carry.key, current);
    const when = gap === 1 ? '어제' : `${util.formatDateLabel(carry.key)}에`;
    box.replaceChildren(
      el('h3', {}, `${when} 못 한 계획 ${carry.plans.length}개`),
      el('ul', {}, carry.plans.map((p) => el('li', {}, p.text, p.due ? el('span', { class: 'muted small' }, ` — ${p.due}`) : null))),
      el(
        'div',
        { class: 'btn-row' },
        el('button', { type: 'button', class: 'btn primary', onclick: () => carryOver(carry) }, '모두 오늘로 가져오기'),
        el(
          'button',
          {
            type: 'button',
            class: 'btn ghost',
            onclick: () => {
              dismissedCarry.add(current);
              renderCarry();
            },
          },
          '숨기기'
        )
      )
    );
    box.hidden = false;
  }

  function carryOver(carry) {
    flush();
    store.updateEntry(current, (e) => {
      for (const p of carry.plans) {
        e.plans.push({ id: util.uid('p'), text: p.text, due: p.due, done: false, carriedFrom: `${carry.key}:${p.id}` });
      }
    });
    renderPlans();
    renderCarry();
    updateDatalists();
    SL.app && SL.app.toast(`계획 ${carry.plans.length}개를 오늘로 가져왔어요.`);
  }

  // ── 순공부 시간 ──

  function renderSessions() {
    const e = entry();
    const total = store.totalMinutes(e);
    const poms = store.pomodoroCount(e);
    $('day-total').textContent = util.formatMinutes(total);
    $('day-poms').textContent = poms ? `· 🍅 ${poms}회` : '';
    const sessions = [...e.sessions].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    $('session-list').replaceChildren(
      ...(sessions.length
        ? sessions.map((s) =>
            el(
              'li',
              {},
              el('span', { class: 's-time' }, util.timeOfISO(s.start)),
              el('span', { class: 's-label' }, s.label || el('span', { class: 'muted' }, '(내용 없음)')),
              s.tag ? el('span', { class: 'badge tag' }, s.tag) : null,
              el('span', { class: `badge ${s.source}` }, s.source === 'manual' ? '수동' : s.full ? '🍅 타이머' : '타이머'),
              el('span', { class: 's-min' }, `${s.minutes}분`),
              el(
                'button',
                {
                  type: 'button',
                  class: 'icon-btn del',
                  'aria-label': `${s.minutes}분 기록 삭제`,
                  title: '기록 삭제',
                  onclick: () => {
                    if (!confirm(`${util.timeOfISO(s.start)} · ${s.minutes}분 기록을 지울까요?`)) return;
                    store.updateEntry(current, (x) => {
                      x.sessions = x.sessions.filter((y) => y.id !== s.id);
                    });
                  },
                },
                '✕'
              )
            )
          )
        : [el('li', { class: 'empty' }, '타이머로 집중하면 여기에 기록돼요.')])
    );
  }

  // ── 배운 점 미리보기 ──

  function renderLearned() {
    $('learned-edit').setAttribute('aria-pressed', String(!preview));
    $('learned-preview').setAttribute('aria-pressed', String(preview));
    $('learned').hidden = preview;
    const view = $('learned-view');
    view.hidden = !preview;
    if (preview) view.innerHTML = util.renderMarkdown($('learned').value); // renderMarkdown이 이스케이프함
  }

  // ── 자동완성 목록 (태그 / 공부할 내용) ──

  function updateDatalists() {
    $('tag-options').replaceChildren(...store.allTags().map((t) => el('option', { value: t })));
    const labels = new Set();
    for (const key of new Set([util.todayKey(), current])) {
      const e = store.getEntry(key);
      if (!e) continue;
      e.done.forEach((d) => d.text.trim() && labels.add(d.text.trim()));
      e.plans.forEach((p) => !p.done && p.text.trim() && labels.add(p.text.trim()));
    }
    $('label-options').replaceChildren(...[...labels].map((t) => el('option', { value: t })));
  }

  // ── 전체 그리기 ──

  function renderAll() {
    const e = entry();
    renderDate();
    $('topic').value = e.topic;
    $('learned').value = e.learned;
    $('reflection').value = e.reflection;
    renderLearned();
    renderDone();
    renderPlans();
    renderCarry();
    renderSessions();
    updateDatalists();
  }

  function init() {
    $('prev-day').addEventListener('click', () => setDate(util.addDays(current, -1)));
    $('next-day').addEventListener('click', () => setDate(util.addDays(current, 1)));
    $('go-today').addEventListener('click', () => setDate(util.todayKey()));

    $('topic').addEventListener('input', (ev) => queueSave('topic', (e) => (e.topic = ev.target.value)));
    $('learned').addEventListener('input', (ev) => queueSave('learned', (e) => (e.learned = ev.target.value), 600));
    $('reflection').addEventListener('input', (ev) => queueSave('reflection', (e) => (e.reflection = ev.target.value), 600));

    $('learned-edit').addEventListener('click', () => {
      preview = false;
      renderLearned();
      $('learned').focus();
    });
    $('learned-preview').addEventListener('click', () => {
      preview = true;
      renderLearned();
    });

    $('done-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const text = $('done-text').value.trim();
      if (!text) return;
      const tag = $('done-tag').value.trim();
      flush();
      store.updateEntry(current, (e) => e.done.push({ id: util.uid('d'), text, tag }));
      $('done-text').value = '';
      renderDone();
      updateDatalists();
      $('done-text').focus();
    });

    $('plan-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const text = $('plan-text').value.trim();
      if (!text) return;
      const due = $('plan-due').value.trim();
      flush();
      store.updateEntry(current, (e) => e.plans.push({ id: util.uid('p'), text, due, done: false }));
      $('plan-text').value = '';
      $('plan-due').value = '';
      renderPlans();
      updateDatalists();
      $('plan-text').focus();
    });

    $('manual-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const minutes = Math.round(Number($('manual-min').value));
      if (!(minutes >= 1 && minutes <= 1440)) return;
      const label = $('manual-label').value.trim();
      const tag = $('manual-tag').value.trim();
      const start = current === util.todayKey() ? util.toISOKST() : `${current}T${util.toISOKST().slice(11)}`;
      flush();
      store.updateEntry(current, (e) =>
        e.sessions.push({ id: util.uid('m'), start, minutes, label, tag, source: 'manual', full: false })
      );
      $('manual-form').reset();
      SL.app && SL.app.toast(`${minutes}분을 순공부 시간에 더했어요.`);
    });

    $('export-md').addEventListener('click', () => {
      flush();
      util.download(`공부일지_${current}.md`, store.entryToMarkdown(current), 'text/markdown;charset=utf-8');
    });

    // 다른 곳(타이머·다른 탭)에서 바뀐 내용: 입력칸은 건드리지 않고 표시만 갱신
    bus.on('entries-changed', (key) => {
      if (key === current) {
        renderSessions();
        renderPlanRate();
      }
      updateDatalists();
    });
    bus.on('data-replaced', renderAll);
    bus.on('saved', () => setStatus(`저장됨 ✓ ${util.timeOfISO(util.toISOKST())}`));
    bus.on('save-error', () => setStatus('⚠ 저장 실패: 브라우저 저장공간을 확인하세요', true));
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', () => document.hidden && flush());

    renderAll();
  }

  SL.journal = { init, setDate, renderAll, flush, current: () => current };
})();
