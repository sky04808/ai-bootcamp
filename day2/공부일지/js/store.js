/* 저장소: localStorage 읽기/쓰기, 데이터 정규화, 백업(JSON) 내보내기/가져오기, 일지 .md 변환 */
(function () {
  'use strict';
  const SL = (window.SL = window.SL || {});
  const { util, bus } = SL;

  const KEY = 'study-log:v1';
  const VERSION = 1;

  const DEFAULT_SETTINGS = {
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    longBreakEvery: 4,
    dailyGoalMin: 180,
    theme: 'system',
    sound: true,
  };

  // 설정 값의 허용 범위 [최소, 최대]
  const SETTING_RANGES = {
    focusMin: [1, 180],
    shortBreakMin: [1, 60],
    longBreakMin: [1, 120],
    longBreakEvery: [1, 12],
    dailyGoalMin: [10, 1440],
  };

  function defaultTimer(settings) {
    const sec = (settings || DEFAULT_SETTINGS).focusMin * 60;
    return {
      phase: 'focus', // focus | short | long
      running: false,
      startedAt: null, // 마지막으로 시작/재개한 시각(ms)
      durationSec: sec, // 이번 구간 전체 길이
      remainingSec: sec, // 마지막 일시정지 시점의 남은 시간
      label: '',
      tag: '',
      cycle: 0, // 이번 세트에서 끝까지 채운 집중 횟수
      segmentId: null, // 진행 중인 집중 구간 id (= 기록될 session id)
      segmentStart: null, // 집중 구간을 처음 시작한 시각(ISO, KST)
    };
  }

  let state = null;

  // ── 정규화: 어떤 입력이 와도 앱이 쓰는 모양으로 맞춘다 ──
  const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
  const arr = (v) => (Array.isArray(v) ? v : []);

  function clampSetting(key, v) {
    const n = Math.round(Number(v));
    const [lo, hi] = SETTING_RANGES[key];
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : DEFAULT_SETTINGS[key];
  }

  function normalizeSettings(s) {
    const out = { ...DEFAULT_SETTINGS };
    s = s && typeof s === 'object' ? s : {};
    for (const k of Object.keys(SETTING_RANGES)) if (k in s) out[k] = clampSetting(k, s[k]);
    if (['system', 'light', 'dark'].includes(s.theme)) out.theme = s.theme;
    if (typeof s.sound === 'boolean') out.sound = s.sound;
    return out;
  }

  function normalizeEntry(e, key) {
    e = e && typeof e === 'object' ? e : {};
    return {
      date: key,
      topic: str(e.topic),
      done: arr(e.done).map((d) => ({ id: str(d.id) || util.uid('d'), text: str(d.text), tag: str(d.tag) })),
      learned: str(e.learned),
      plans: arr(e.plans).map((p) => {
        const plan = { id: str(p.id) || util.uid('p'), text: str(p.text), due: str(p.due), done: !!p.done };
        if (p.carriedFrom) plan.carriedFrom = str(p.carriedFrom);
        return plan;
      }),
      reflection: str(e.reflection),
      sessions: arr(e.sessions)
        .map((s) => ({
          id: str(s.id) || util.uid('s'),
          start: str(s.start) || `${key}T12:00:00+09:00`,
          minutes: Math.max(0, Math.round(Number(s.minutes) || 0)),
          label: str(s.label),
          tag: str(s.tag),
          source: s.source === 'manual' ? 'manual' : 'timer',
          full: !!s.full,
        }))
        .filter((s) => s.minutes > 0),
      updatedAt: str(e.updatedAt) || util.toISOKST(),
    };
  }

  function normalizeTimer(t, settings) {
    const base = defaultTimer(settings);
    if (!t || typeof t !== 'object' || !['focus', 'short', 'long'].includes(t.phase)) return base;
    const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
    const out = { ...base, ...t };
    out.running = !!t.running && Number.isFinite(Number(t.startedAt));
    out.startedAt = out.running ? Number(t.startedAt) : null;
    out.durationSec = num(t.durationSec, base.durationSec);
    out.remainingSec = Math.min(out.durationSec, Math.max(0, num(t.remainingSec, out.durationSec)));
    out.cycle = Math.max(0, Math.round(num(t.cycle, 0)));
    out.label = str(t.label);
    out.tag = str(t.tag);
    return out;
  }

  function normalize(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const settings = normalizeSettings(raw.settings);
    const entries = {};
    const src = raw.entries && typeof raw.entries === 'object' ? raw.entries : {};
    for (const [key, e] of Object.entries(src)) {
      if (!util.isValidKey(key)) continue;
      const entry = normalizeEntry(e, key);
      if (!isEmptyEntry(entry)) entries[key] = entry;
    }
    return { version: VERSION, settings, entries, timer: normalizeTimer(raw.timer, settings) };
  }

  function emptyEntry(key) {
    return normalizeEntry({}, key);
  }

  function isEmptyEntry(e) {
    return (
      !e.topic.trim() && !e.done.length && !e.learned.trim() && !e.plans.length && !e.reflection.trim() && !e.sessions.length
    );
  }

  // ── 읽기/쓰기 ──

  function readRaw() {
    try {
      return localStorage.getItem(KEY);
    } catch (e) {
      return null;
    }
  }

  async function loadSeed() {
    if (/^https?:$/.test(location.protocol)) {
      try {
        const res = await fetch('data/seed.json', { cache: 'no-store' });
        if (res.ok) return await res.json();
      } catch (e) {
        /* 아래 seed.js 로 대체 */
      }
    }
    return window.STUDY_LOG_SEED || null;
  }

  // 앱 시작 시 1회. 저장된 데이터가 없으면 seed를 불러온다.
  async function init() {
    const raw = readRaw();
    if (raw) {
      try {
        state = normalize(JSON.parse(raw));
        return { seeded: false };
      } catch (e) {
        // 깨진 데이터는 지우지 않고 다른 키로 보관
        try {
          localStorage.setItem(`${KEY}:corrupt-${Date.now()}`, raw);
        } catch (_) {
          /* 무시 */
        }
      }
    }
    const seed = await loadSeed();
    state = normalize(seed || {});
    save();
    return { seeded: !!seed };
  }

  // 다른 탭에서 바뀐 내용을 다시 읽는다
  function reload() {
    const raw = readRaw();
    if (!raw) return;
    try {
      state = normalize(JSON.parse(raw));
    } catch (e) {
      /* 무시 */
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      bus.emit('saved');
      return true;
    } catch (e) {
      bus.emit('save-error', e);
      return false;
    }
  }

  // ── 일지 ──

  function getEntry(key) {
    return state.entries[key] || null;
  }

  // mutator(entry)로 고친 뒤 저장. 내용이 비면 일지를 지운다.
  function updateEntry(key, mutator) {
    const entry = state.entries[key] ? state.entries[key] : emptyEntry(key);
    mutator(entry);
    entry.updatedAt = util.toISOKST();
    if (isEmptyEntry(entry)) delete state.entries[key];
    else state.entries[key] = entry;
    save();
    bus.emit('entries-changed', key);
  }

  function sortedKeys() {
    return Object.keys(state.entries).sort();
  }

  function totalMinutes(entry) {
    return entry ? entry.sessions.reduce((sum, s) => sum + s.minutes, 0) : 0;
  }

  function minutesOn(key) {
    return totalMinutes(state.entries[key]);
  }

  function pomodoroCount(entry) {
    return entry ? entry.sessions.filter((s) => s.source === 'timer' && s.full).length : 0;
  }

  // 계획 달성률: { done, total } (계획이 없으면 total 0)
  function planProgress(entry) {
    const plans = entry ? entry.plans : [];
    return { done: plans.filter((p) => p.done).length, total: plans.length };
  }

  // 지금까지 쓴 과목 태그 목록
  function allTags() {
    const set = new Set();
    for (const e of Object.values(state.entries)) {
      e.done.forEach((d) => d.tag.trim() && set.add(d.tag.trim()));
      e.sessions.forEach((s) => s.tag.trim() && set.add(s.tag.trim()));
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'ko'));
  }

  // ── 설정·타이머 ──

  function updateSettings(patch) {
    state.settings = normalizeSettings({ ...state.settings, ...patch });
    save();
    bus.emit('settings-changed', state.settings);
  }

  function setTimer(timer) {
    state.timer = timer;
    save();
    bus.emit('timer-changed', timer);
  }

  // ── 백업 ──

  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }

  // mode: 'merge'(같은 날짜는 더 최근에 고친 쪽) | 'overwrite'(전부 교체)
  function importJSON(text, mode) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error('JSON 파일을 읽을 수 없습니다.');
    }
    if (!data || typeof data !== 'object' || !data.entries || typeof data.entries !== 'object') {
      throw new Error('공부일지 백업 파일이 아닙니다.');
    }
    if (Number(data.version) > VERSION) throw new Error('더 새로운 버전에서 만든 백업 파일입니다.');
    const incoming = normalize(data);
    const result = { added: 0, replaced: 0, kept: 0 };

    if (mode === 'overwrite') {
      result.added = Object.keys(incoming.entries).length;
      state = { ...incoming, timer: state.timer }; // 진행 중인 타이머는 유지
    } else {
      for (const [key, e] of Object.entries(incoming.entries)) {
        const cur = state.entries[key];
        if (!cur) {
          state.entries[key] = e;
          result.added++;
        } else if (Date.parse(e.updatedAt) > Date.parse(cur.updatedAt)) {
          state.entries[key] = e;
          result.replaced++;
        } else {
          result.kept++;
        }
      }
    }
    save();
    bus.emit('data-replaced');
    return result;
  }

  function clearAll() {
    state = normalize({ settings: state.settings });
    save();
    bus.emit('data-replaced');
  }

  // 일지 1건 → 기획서 4.5 양식의 마크다운
  function entryToMarkdown(key) {
    const e = state.entries[key] || emptyEntry(key);
    const none = '(없음)';
    const done = e.done.filter((d) => d.text.trim());
    const plans = e.plans.filter((p) => p.text.trim());
    const lines = [
      `# 📘 공부일지 — ${util.formatDateLabel(key)}`,
      '',
      '## 오늘의 주제',
      e.topic.trim() ? `**${e.topic.trim()}**` : none,
      '',
      '---',
      '',
      '## 1. 오늘 한 일',
      ...(done.length ? done.map((d) => `- ${d.text.trim()}`) : [`- ${none}`]),
      '',
      '---',
      '',
      '## 2. 순공부 시간',
      `- 합계: ${util.formatMinutes(totalMinutes(e))} (뽀모도로 ${pomodoroCount(e)}회)`,
      '',
      '---',
      '',
      '## 3. 배운 점',
      e.learned.trim() || none,
      '',
      '---',
      '',
      '## 4. 앞으로의 계획',
      ...(plans.length
        ? plans.map((p) => `- [${p.done ? 'x' : ' '}] ${p.text.trim()}${p.due.trim() ? ` — ${p.due.trim()}` : ''}`)
        : [`- ${none}`]),
      '',
      '---',
      '',
      '## 5. 느낀 점',
      e.reflection.trim() || none,
      '',
    ];
    return lines.join('\n');
  }

  SL.store = {
    KEY,
    DEFAULT_SETTINGS,
    SETTING_RANGES,
    init,
    reload,
    save,
    normalize,
    defaultTimer,
    get: () => state,
    getEntry,
    emptyEntry,
    isEmptyEntry,
    updateEntry,
    sortedKeys,
    totalMinutes,
    minutesOn,
    pomodoroCount,
    planProgress,
    allTags,
    updateSettings,
    setTimer,
    exportJSON,
    importJSON,
    clearAll,
    entryToMarkdown,
  };
})();
