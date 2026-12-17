/* 앱 초기화: 탭 전환, 테마, 설정 화면, 백업 UI, 토스트, 다른 탭 동기화 */
(function () {
  'use strict';
  const SL = window.SL;
  const { util, bus, store } = SL;
  const $ = (id) => document.getElementById(id);
  const VIEWS = ['today', 'history', 'stats', 'settings'];

  // ── 토스트 ──
  let toastTimer = null;
  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), ms || 2800);
  }

  // ── 탭 ──
  function showView(name, focusTab) {
    if (!VIEWS.includes(name)) name = 'today';
    for (const v of VIEWS) {
      const tab = $(`tab-${v}`);
      const on = v === name;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      $(`view-${v}`).hidden = !on;
      if (on && focusTab) tab.focus();
    }
    if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
    bus.emit('view-shown', name);
  }

  function initTabs() {
    const tabs = VIEWS.map((v) => $(`tab-${v}`));
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => showView(tab.dataset.view));
      // 좌우 화살표로 탭 이동
      tab.addEventListener('keydown', (ev) => {
        const step = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        ev.preventDefault();
        showView(VIEWS[(i + step + VIEWS.length) % VIEWS.length], true);
      });
    });
    window.addEventListener('hashchange', () => showView(location.hash.slice(1)));
    showView(location.hash.slice(1));
  }

  // 기록 탭 등에서 특정 날짜 일지 열기
  function openDate(key) {
    SL.journal.setDate(key);
    showView('today');
    window.scrollTo({ top: 0 });
  }

  // ── 테마 ──
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  function applyTheme() {
    const theme = store.get().settings.theme;
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }

  function toggleTheme() {
    const now = document.documentElement.dataset.theme || (systemDark.matches ? 'dark' : 'light');
    store.updateSettings({ theme: now === 'dark' ? 'light' : 'dark' });
  }

  // ── 설정 ──
  function fillSettings() {
    const s = store.get().settings;
    const form = $('settings-form');
    for (const k of Object.keys(store.SETTING_RANGES)) form.elements[k].value = s[k];
    form.elements.theme.value = s.theme;
    form.elements.sound.checked = s.sound;
  }

  function initSettings() {
    const form = $('settings-form');
    form.addEventListener('submit', (ev) => ev.preventDefault());
    form.addEventListener('change', () => {
      const patch = { theme: form.elements.theme.value, sound: form.elements.sound.checked };
      for (const k of Object.keys(store.SETTING_RANGES)) patch[k] = form.elements[k].value;
      store.updateSettings(patch);
      fillSettings(); // 범위를 벗어난 값은 보정된 값으로 다시 표시
      toast('설정을 저장했어요.', 1500);
    });

    $('export-json').addEventListener('click', () => {
      SL.journal.flush();
      util.download(`study-log-backup-${util.todayKey()}.json`, store.exportJSON(), 'application/json');
      toast('백업 파일을 내려받았어요.');
    });

    $('import-btn').addEventListener('click', async () => {
      const file = $('import-file').files[0];
      if (!file) {
        toast('먼저 백업 JSON 파일을 선택하세요.');
        return;
      }
      const mode = document.querySelector('input[name="import-mode"]:checked').value;
      if (mode === 'overwrite' && !confirm('지금 이 브라우저의 일지를 모두 지우고 백업으로 교체할까요?')) return;
      try {
        SL.journal.flush();
        const r = store.importJSON(await file.text(), mode);
        fillSettings();
        $('import-file').value = '';
        toast(
          mode === 'overwrite'
            ? `일지 ${r.added}개로 교체했어요.`
            : `가져오기 완료: 새 일지 ${r.added}개, 교체 ${r.replaced}개, 유지 ${r.kept}개`,
          4000
        );
      } catch (e) {
        toast(`⚠ ${e.message}`, 4000);
      }
    });

    $('clear-all').addEventListener('click', () => {
      if (!confirm('이 브라우저에 저장된 모든 일지와 기록을 지울까요?\n먼저 JSON 백업을 받아 두는 것을 권장해요.')) return;
      SL.journal.flush();
      store.clearAll();
      toast('모든 일지를 지웠어요.');
    });

    fillSettings();
  }

  // ── 자정이 지나면 '오늘'을 새 날짜로 ──
  let lastToday = util.todayKey();
  function watchDayChange() {
    setInterval(() => {
      const now = util.todayKey();
      if (now === lastToday) return;
      if (SL.journal.current() === lastToday) SL.journal.setDate(now);
      lastToday = now;
      bus.emit('day-changed', now);
    }, 30 * 1000);
  }

  async function init() {
    const { seeded } = await store.init();
    applyTheme();
    bus.on('settings-changed', applyTheme);
    systemDark.addEventListener('change', applyTheme);
    $('theme-toggle').addEventListener('click', toggleTheme);

    SL.journal.init();
    for (const mod of ['timer', 'history', 'stats']) if (SL[mod]) SL[mod].init();
    initSettings();
    bus.on('settings-changed', fillSettings);
    bus.on('data-replaced', applyTheme);
    initTabs();
    watchDayChange();

    // 다른 탭에서 저장하면 다시 읽어서 화면을 맞춘다
    window.addEventListener('storage', (ev) => {
      if (ev.key !== store.KEY) return;
      store.reload();
      bus.emit('data-replaced');
    });

    try {
      localStorage.setItem('study-log:probe', '1');
      localStorage.removeItem('study-log:probe');
      if (seeded) toast('예시 일지(2026.12.16)를 불러왔어요. 기록 탭에서 볼 수 있어요.', 4000);
    } catch (e) {
      toast('⚠ 이 브라우저에서는 저장이 되지 않아요. 백업을 꼭 내려받으세요.', 6000);
    }
  }

  SL.app = { toast, showView, openDate };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
