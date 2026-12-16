/* 공통 유틸: 한국 시간(KST) 날짜, 시간 포맷, DOM 헬퍼, 마크다운 렌더러, 이벤트 버스 */
(function () {
  'use strict';
  const SL = (window.SL = window.SL || {});

  const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  // ── 날짜 (모든 날짜 키는 KST 기준 YYYY-MM-DD) ──

  // 시각(ms) → KST 날짜 키
  function dateKey(ms) {
    return new Date((ms === undefined ? Date.now() : ms) + KST_OFFSET_MS).toISOString().slice(0, 10);
  }

  function todayKey() {
    return dateKey(Date.now());
  }

  // 시각(ms) → "2026-12-16T10:00:00+09:00"
  function toISOKST(ms) {
    const t = ms === undefined ? Date.now() : ms;
    return new Date(t + KST_OFFSET_MS).toISOString().slice(0, 19) + '+09:00';
  }

  // ISO 문자열 → KST "HH:MM"
  function timeOfISO(iso) {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return '';
    return new Date(ms + KST_OFFSET_MS).toISOString().slice(11, 16);
  }

  // 날짜 키 계산은 UTC 자정으로 바꿔서 한다 (시간대 영향 없음)
  function keyToUTC(key) {
    return new Date(key + 'T00:00:00Z');
  }

  function isValidKey(key) {
    return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && keyToUTC(key).toISOString().slice(0, 10) === key;
  }

  function addDays(key, n) {
    return new Date(keyToUTC(key).getTime() + n * DAY_MS).toISOString().slice(0, 10);
  }

  // a → b 까지 일수 (b가 뒤면 양수)
  function diffDays(a, b) {
    return Math.round((keyToUTC(b) - keyToUTC(a)) / DAY_MS);
  }

  function weekday(key) {
    return WEEKDAYS[keyToUTC(key).getUTCDay()];
  }

  // 월요일=0 … 일요일=6
  function weekdayIndexMon(key) {
    return (keyToUTC(key).getUTCDay() + 6) % 7;
  }

  // "2026.12.16 (수)"
  function formatDateLabel(key) {
    const [y, m, d] = key.split('-');
    return `${y}.${m}.${d} (${weekday(key)})`;
  }

  // ── 시간 포맷 ──

  // 125 → "2시간 5분"
  function formatMinutes(min) {
    const m = Math.max(0, Math.round(min || 0));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h && r) return `${h}시간 ${r}분`;
    if (h) return `${h}시간`;
    return `${r}분`;
  }

  // 125 → "2h 05m"
  function formatShort(min) {
    const m = Math.max(0, Math.round(min || 0));
    return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  }

  // 초 → "MM:SS" (60분 이상이면 "H:MM:SS")
  function formatClock(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  // ── 기타 ──

  function uid(prefix) {
    return (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function escapeHTML(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // DOM 요소 생성: el('li', { class: 'x', onclick: fn }, '텍스트', 자식요소)
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'class') node.className = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k in node && typeof v !== 'string') node[k] = v;
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  // 파일 다운로드
  function download(filename, text, type) {
    const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.append(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }

  // ── 마크다운 렌더러 (제목·굵게·기울임·코드·목록·체크박스·표·인용·구분선·링크) ──
  // 입력은 먼저 이스케이프하므로 HTML 태그는 글자 그대로 보인다.

  function inlineMd(text) {
    const codes = [];
    let s = escapeHTML(text).replace(/`([^`]+)`/g, (_, c) => {
      codes.push(c);
      return `\u0000${codes.length - 1}\u0000`;
    });
    s = s
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*(?!\s)([^*]+?)\*(?!\w)/g, '$1<em>$2</em>')
      .replace(/~~(.+?)~~/g, '<del>$1</del>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
  }

  const LIST_RE = /^\s*([-*+]|\d+[.)])\s+/;
  const isTableSep = (l) => /^[\s|:-]+$/.test(l) && l.includes('-') && l.includes('|');
  const splitRow = (l) =>
    l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

  function renderMarkdown(src) {
    const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;
    const startsTable = (k) => lines[k].includes('|') && k + 1 < lines.length && isTableSep(lines[k + 1]);
    const startsBlock = (k) =>
      /^(#{1,6}\s|```|\s*>)/.test(lines[k]) || LIST_RE.test(lines[k]) || startsTable(k) ||
      /^\s*([-*_])(\s*\1){2,}\s*$/.test(lines[k]);

    while (i < lines.length) {
      const line = lines[i];
      let m;
      if (!line.trim()) {
        i++;
      } else if (/^```/.test(line)) {
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push(`<pre><code>${escapeHTML(buf.join('\n'))}</code></pre>`);
      } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
        const n = m[1].length;
        out.push(`<h${n}>${inlineMd(m[2])}</h${n}>`);
        i++;
      } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
        out.push('<hr>');
        i++;
      } else if (startsTable(i)) {
        const head = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(splitRow(lines[i++]));
        const th = head.map((c) => `<th>${inlineMd(c)}</th>`).join('');
        const tb = rows
          .map((r) => `<tr>${head.map((_, j) => `<td>${inlineMd(r[j] || '')}</td>`).join('')}</tr>`)
          .join('');
        out.push(`<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`);
      } else if (/^\s*>/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
        out.push(`<blockquote>${renderMarkdown(buf.join('\n'))}</blockquote>`);
      } else if (LIST_RE.test(line)) {
        const ordered = /^\s*\d/.test(line);
        const items = [];
        while (i < lines.length && LIST_RE.test(lines[i])) items.push(lines[i++].replace(LIST_RE, ''));
        const lis = items
          .map((t) => {
            const task = t.match(/^\[( |x|X)\]\s+(.*)$/);
            if (task) {
              const checked = task[1] !== ' ' ? ' checked' : '';
              return `<li class="task"><input type="checkbox" disabled${checked}> ${inlineMd(task[2])}</li>`;
            }
            return `<li>${inlineMd(t)}</li>`;
          })
          .join('');
        out.push(ordered ? `<ol>${lis}</ol>` : `<ul>${lis}</ul>`);
      } else {
        const buf = [line];
        i++;
        while (i < lines.length && lines[i].trim() && !startsBlock(i)) buf.push(lines[i++]);
        out.push(`<p>${buf.map(inlineMd).join('<br>')}</p>`);
      }
    }
    return out.join('\n');
  }

  // ── 이벤트 버스 ──
  const listeners = {};
  const bus = {
    on(name, fn) {
      (listeners[name] = listeners[name] || []).push(fn);
    },
    emit(name, payload) {
      for (const fn of listeners[name] || []) {
        try {
          fn(payload);
        } catch (e) {
          console.error(`[bus:${name}]`, e);
        }
      }
    },
  };

  SL.bus = bus;
  SL.util = {
    dateKey,
    todayKey,
    toISOKST,
    timeOfISO,
    isValidKey,
    addDays,
    diffDays,
    weekday,
    weekdayIndexMon,
    formatDateLabel,
    formatMinutes,
    formatShort,
    formatClock,
    uid,
    escapeHTML,
    el,
    download,
    renderMarkdown,
  };
})();
