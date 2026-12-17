/* 뽀모도로 타이머: 시작 시각과의 차이로 계산, 상태는 저장되어 새로고침해도 이어짐.
   순공부 시간에는 집중 구간만 더한다 (휴식·일시정지 제외, 중간 종료 시 실제 흐른 시간, 1분 미만 버림). */
(function () {
  'use strict';
  const SL = window.SL;
  const { util, bus, store } = SL;
  const { el } = util;
  const $ = (id) => document.getElementById(id);

  const PHASE_NAME = { focus: '집중', short: '짧은 휴식', long: '긴 휴식' };
  const RING_LEN = 2 * Math.PI * 54;
  const BASE_TITLE = '공부일지';

  let tickHandle = null;
  let audioCtx = null;

  const settings = () => store.get().settings;
  const timer = () => store.get().timer;

  function phaseSec(phase) {
    const s = settings();
    return (phase === 'focus' ? s.focusMin : phase === 'short' ? s.shortBreakMin : s.longBreakMin) * 60;
  }

  // 지금 남은 시간(초). 실행 중이면 startedAt과의 차이로 계산
  function remaining(now) {
    const t = timer();
    if (!t.running) return t.remainingSec;
    return t.remainingSec - ((now === undefined ? Date.now() : now) - t.startedAt) / 1000;
  }

  // 이번 집중 구간에서 실제로 흐른 시간(초) — 일시정지 시간은 들어가지 않음
  function focusElapsed(now) {
    const t = timer();
    return t.phase === 'focus' && t.segmentId ? Math.max(0, t.durationSec - Math.max(0, remaining(now))) : 0;
  }

  // ── 기록 ──

  // 집중 구간을 시작한 날짜의 일지에 session으로 남긴다. 같은 구간은 한 번만 기록.
  function recordFocus(t, elapsedSec, full) {
    const minutes = Math.floor(elapsedSec / 60);
    if (!t.segmentId || minutes < 1) return 0;
    const key = util.dateKey(Date.parse(t.segmentStart));
    const existing = store.getEntry(key);
    if (existing && existing.sessions.some((s) => s.id === t.segmentId)) return 0;
    store.updateEntry(key, (e) =>
      e.sessions.push({
        id: t.segmentId,
        start: t.segmentStart,
        minutes,
        label: t.label,
        tag: t.tag,
        source: 'timer',
        full,
      })
    );
    return minutes;
  }

  // 다음 구간 준비 (자동 시작하지 않음)
  function nextPhase(t, completedFocus) {
    let phase = 'focus';
    let cycle = t.cycle;
    if (t.phase === 'focus') {
      if (completedFocus) cycle += 1;
      phase = completedFocus && cycle % settings().longBreakEvery === 0 ? 'long' : 'short';
    }
    const sec = phaseSec(phase);
    return {
      ...t,
      phase,
      cycle: phase === 'focus' && t.phase === 'long' ? 0 : cycle,
      running: false,
      startedAt: null,
      durationSec: sec,
      remainingSec: sec,
      segmentId: null,
      segmentStart: null,
    };
  }

  // ── 조작 ──

  function start() {
    const t = { ...timer() };
    if (t.running) return;
    if (t.remainingSec <= 0) return;
    if (t.phase === 'focus' && !t.segmentId) {
      t.segmentId = util.uid('s');
      t.segmentStart = util.toISOKST();
      t.label = $('t-label').value.trim();
      t.tag = $('t-tag').value.trim();
    }
    t.running = true;
    t.startedAt = Date.now();
    store.setTimer(t);
    prepareAlerts();
    render();
  }

  function pause() {
    const t = { ...timer() };
    if (!t.running) return;
    t.remainingSec = Math.max(0, remaining());
    t.running = false;
    t.startedAt = null;
    store.setTimer(t);
    render();
  }

  // 구간을 끝까지 채웠을 때
  function complete() {
    // 다른 탭이 먼저 처리했을 수 있으니 최신 상태를 다시 읽고 확인
    store.reload();
    if (!timer().running || remaining() > 0) return render();
    const t = timer();
    let msg;
    if (t.phase === 'focus') {
      const min = recordFocus(t, t.durationSec, true);
      const next = nextPhase(t, true);
      msg = `집중 ${min}분 완료! ${PHASE_NAME[next.phase]} ${Math.round(next.durationSec / 60)}분을 시작하세요.`;
      store.setTimer(next);
    } else {
      msg = '휴식 끝! 다시 집중해 볼까요?';
      store.setTimer(nextPhase(t, false));
    }
    alertUser(msg);
    setStatus(msg);
    render();
  }

  // 건너뛰기: 집중 중이었다면 흐른 시간만 기록
  function skip() {
    const t = timer();
    const min = recordFocus(t, focusElapsed(), false);
    store.setTimer(nextPhase(t, false));
    setStatus(min ? `집중 ${min}분을 기록하고 넘어갔어요.` : `${PHASE_NAME[timer().phase]}으로 넘어갔어요.`);
    render();
  }

  // 초기화: 집중 중이었다면 흐른 시간만 기록하고 처음(집중, 0회)으로
  function reset() {
    const t = timer();
    const min = recordFocus(t, focusElapsed(), false);
    store.setTimer({ ...store.defaultTimer(settings()), label: t.label, tag: t.tag });
    setStatus(min ? `집중 ${min}분을 기록하고 초기화했어요.` : '초기화했어요.');
    render();
  }

  // ── 알림 (알림음 + 브라우저 알림) ──

  function prepareAlerts() {
    // 오디오는 사용자가 누를 때 만들어 둬야 나중에 소리가 난다
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {
      audioCtx = null;
    }
    if ('Notification' in window && Notification.permission === 'default') {
      try {
        Notification.requestPermission();
      } catch (e) {
        /* 무시 */
      }
    }
  }

  function beep() {
    if (!settings().sound || !audioCtx) return;
    const now = audioCtx.currentTime;
    [0, 0.25, 0.5].forEach((offset, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 2 ? 1046 : 880;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.25);
    });
  }

  function alertUser(msg) {
    beep();
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('🍅 공부일지', { body: msg, tag: 'study-log-timer' });
      } catch (e) {
        /* 무시 */
      }
    }
  }

  // ── 화면 ──

  function setStatus(text) {
    $('timer-status').textContent = text;
  }

  function renderClock() {
    const t = timer();
    const left = Math.max(0, remaining());
    const clock = util.formatClock(left);
    $('timer-clock').textContent = clock;
    const ratio = t.durationSec ? left / t.durationSec : 1;
    $('ring-fg').style.strokeDashoffset = String(RING_LEN * (1 - ratio));
    document.title = t.running
      ? `${clock} ${PHASE_NAME[t.phase]} · ${BASE_TITLE}`
      : t.remainingSec < t.durationSec
        ? `⏸ ${clock} · ${BASE_TITLE}`
        : BASE_TITLE;
  }

  function renderToday() {
    const today = store.getEntry(util.todayKey());
    const total = store.totalMinutes(today);
    const goal = settings().dailyGoalMin;
    const pct = Math.min(100, Math.round((total / goal) * 100));
    $('t-today').textContent = util.formatShort(total);
    $('t-goal-fill').style.width = `${pct}%`;
    $('t-goal-bar').setAttribute('aria-valuenow', String(pct));
    $('t-goal-text').textContent = `하루 목표 ${util.formatMinutes(goal)} 중 ${pct}%`;
    const poms = store.pomodoroCount(today);
    const box = $('t-tomatoes');
    box.setAttribute('aria-label', `오늘 완료한 뽀모도로 ${poms}회`);
    box.textContent = poms > 12 ? `${'🍅'.repeat(12)} ×${poms}` : '🍅'.repeat(poms);
    if (!poms) box.append(el('span', { class: 'muted small' }, '아직 완료한 뽀모도로가 없어요'));
  }

  function render() {
    const t = timer();
    const panel = $('timer');
    panel.dataset.phase = t.phase;
    panel.classList.toggle('paused', !t.running && t.remainingSec < t.durationSec);
    panel.querySelectorAll('.phase-pills span').forEach((s) => s.classList.toggle('active', s.dataset.phase === t.phase));
    $('timer-phase').textContent = `${PHASE_NAME[t.phase]}${t.phase === 'focus' ? ` · ${(t.cycle % settings().longBreakEvery) + 1}/${settings().longBreakEvery}` : ''}`;
    const startBtn = $('t-start');
    startBtn.textContent = t.running ? '일시정지' : t.remainingSec < t.durationSec ? '계속' : '시작';
    startBtn.setAttribute('aria-pressed', String(t.running));
    // 진행 중인 집중의 공부 내용은 고정 (바꾸면 다음 기록에 반영)
    if (document.activeElement !== $('t-label')) $('t-label').value = t.label;
    if (document.activeElement !== $('t-tag')) $('t-tag').value = t.tag;
    renderClock();
    renderToday();
    if (t.running && !tickHandle) tickHandle = setInterval(tick, 250);
    if (!t.running && tickHandle) {
      clearInterval(tickHandle);
      tickHandle = null;
    }
  }

  function tick() {
    const t = timer();
    if (!t.running) return render();
    if (remaining() <= 0) complete();
    else renderClock();
  }

  // 새로고침·탭 복귀 시: 그 사이 끝난 구간을 처리
  function restore() {
    const t = timer();
    if (t.running && remaining() <= 0) complete();
    else if (t.running) setStatus(`${PHASE_NAME[t.phase]} 중이에요.`);
    else if (t.remainingSec < t.durationSec) setStatus('일시정지됨');
    render();
  }

  // 오늘 한 일에 같은 내용이 있으면 그 태그를 채워 준다
  function suggestTag() {
    const label = $('t-label').value.trim();
    const today = store.getEntry(util.todayKey());
    const match = today && today.done.find((d) => d.text.trim() === label && d.tag);
    if (match && !$('t-tag').value.trim()) $('t-tag').value = match.tag;
  }

  // 입력한 공부 내용/태그를 타이머 상태에 반영 (진행 중인 집중 기록에도 적용)
  function saveLabel() {
    const t = timer();
    const label = $('t-label').value.trim();
    const tag = $('t-tag').value.trim();
    if (t.label !== label || t.tag !== tag) store.setTimer({ ...t, label, tag });
  }

  function init() {
    $('t-start').addEventListener('click', () => (timer().running ? pause() : start()));
    $('t-skip').addEventListener('click', skip);
    $('t-reset').addEventListener('click', () => {
      const t = timer();
      if (t.phase === 'focus' && t.segmentId && !confirm('초기화할까요? 지금까지 집중한 시간은 기록돼요.')) return;
      reset();
    });
    $('t-label').addEventListener('change', () => {
      suggestTag();
      saveLabel();
    });
    $('t-tag').addEventListener('change', saveLabel);

    // 설정이 바뀌면, 시작 전인 구간에는 새 길이를 바로 적용
    bus.on('settings-changed', () => {
      const t = timer();
      if (!t.running && t.remainingSec === t.durationSec) {
        const sec = phaseSec(t.phase);
        if (sec !== t.durationSec) store.setTimer({ ...t, durationSec: sec, remainingSec: sec });
      }
      render();
    });
    bus.on('entries-changed', renderToday);
    bus.on('data-replaced', restore);
    bus.on('day-changed', renderToday);
    document.addEventListener('visibilitychange', () => !document.hidden && restore());
    restore();
  }

  SL.timer = { init, start, pause, skip, reset, complete, tick, remaining, render };
})();
