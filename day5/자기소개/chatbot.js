/* 자기소개 챗봇: 오른쪽 아래 버튼을 누르면 열리는 대화창.
   질문은 Supabase Edge Function(ask-profile)이 자기소개 자료를 찾아 Gemini로 답한다. 로그인 없이 사용. */
(() => {
  const ENDPOINT = 'https://euaunxtwwvawsqwwavfc.supabase.co/functions/v1/ask-profile';
  const API_KEY = 'sb_publishable_N-3-UIOCXV68z1yy3SaIyw_Z64p2KyG'; // 공개용 키
  const STORE = 'profile-chat';
  const TIMEOUT_MS = 25000; // 서버는 임베딩 검색 + Gemini 답변을 차례로 하므로 여유 있게 25초
  const EXAMPLES = ['어떤 프로젝트를 했어?', '돌봄 비서는 어떤 서비스야?', '알뜰 냉장고 추천 공식은?', '어떤 기술을 쓸 줄 알아?'];
  const HELLO = '안녕하세요! 김성현 소개 도우미예요.\n성현 님과 두 프로젝트(우리집 돌봄 비서, 알뜰 냉장고)에 대해 궁금한 걸 물어보세요.';

  // 페이지를 옮겨 다녀도 대화가 이어지게 탭 안에서만 저장
  let log = [];
  try { log = JSON.parse(sessionStorage.getItem(STORE) || '[]'); } catch (e) {}
  const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify(log.slice(-20))); } catch (e) {} };

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  // 답변의 **굵게**와 GitHub 주소만 꾸미고, 나머지는 글자 그대로
  function format(text) {
    const esc = text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    return esc
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/https:\/\/github\.com\/[\w\-\/]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  }

  const btn = el('button', 'cb-open');
  btn.type = 'button';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'cb-panel');
  btn.innerHTML = '<span aria-hidden="true">💬</span> 물어보기';

  const panel = el('section', 'cb-panel');
  panel.id = 'cb-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', '김성현 소개 챗봇');
  panel.innerHTML = `
    <header class="cb-head"><b>성현 소개 도우미</b><span>자기소개 페이지 내용으로 답해요</span>
      <button type="button" class="cb-close" aria-label="챗봇 닫기">×</button></header>
    <div class="cb-log" role="log" aria-live="polite"></div>
    <div class="cb-ex"></div>
    <form class="cb-form">
      <label class="cb-sr" for="cb-q">질문</label>
      <textarea id="cb-q" rows="1" maxlength="300" placeholder="궁금한 걸 물어보세요"></textarea>
      <button type="submit" class="cb-send">보내기</button>
    </form>`;
  document.body.append(btn, panel);

  const $log = panel.querySelector('.cb-log');
  const $ex = panel.querySelector('.cb-ex');
  const $q = panel.querySelector('#cb-q');
  const $send = panel.querySelector('.cb-send');
  let busy = false;

  function bubble(role, text, cls = '') {
    const b = el('div', `cb-msg cb-${role} ${cls}`);
    if (role === 'model') b.innerHTML = format(text); else b.textContent = text;
    $log.append(b);
    $log.scrollTop = $log.scrollHeight;
    return b;
  }
  function draw() {
    $log.textContent = '';
    bubble('model', HELLO);
    log.forEach((t) => bubble(t.role, t.text));
    $ex.hidden = log.length > 0;
  }
  EXAMPLES.forEach((q) => { const b = el('button', '', q); b.type = 'button'; b.onclick = () => ask(q); $ex.append(b); });

  // 서버가 안내 문구 없이 실패했을 때 상태 코드별로 방문자에게 보여 줄 말
  const GENERIC_ERROR = '답변을 만들지 못했어요. 잠시 뒤에 다시 시도해 주세요.';
  function statusMessage(status) {
    if (status === 401 || status === 403) return '지금은 챗봇을 쓸 수 없어요. 잠시 뒤에 다시 와 주세요.';
    if (status === 429) return '질문이 많아 잠시 쉬는 중이에요. 1분 뒤에 다시 물어봐 주세요.';
    return GENERIC_ERROR;
  }

  async function ask(question) {
    question = question.trim();
    if (!question || busy) return;
    // 지난번에 실패한 질문과 그 오류 안내는 지운다 (다시 보냈을 때 같은 질문이 두 번 보이지 않게).
    // 다른 질문을 보내도 지운다: 실패한 질문은 대화 기록(log)에 없으므로 화면도 기록과 맞춘다
    $log.querySelectorAll('.cb-failed, .cb-err').forEach((n) => n.remove());
    busy = true; $send.disabled = true; $ex.hidden = true; $q.value = '';
    const mine = bubble('user', question);
    const wait = bubble('model', '자료를 찾아보는 중…', 'cb-wait');
    // 서버가 응답하지 않으면 TIMEOUT_MS 뒤에 요청을 끊는다
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      let answer = null, error = null;
      try {
        const res = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: API_KEY },
          body: JSON.stringify({ question, history: log.slice(-6) }),
          signal: ctrl.signal,
        });
        // 본문을 읽다가 시간이 초과된 경우는 삼키지 않고 아래 catch로 넘겨 '응답이 늦어요'로 안내한다
        const data = (await res.json().catch((e) => { if (e.name === 'AbortError') throw e; return {}; })) || {};
        if (res.ok && typeof data.answer === 'string' && data.answer) answer = data.answer;
        // 우리 서버(ask-profile)는 {error: '안내 문구'}로 답한다. 그 문구가 없으면(게이트웨이 거부, 서버 고장) 상태 코드로 안내를 고른다
        else error = typeof data.error === 'string' && data.error ? data.error : statusMessage(res.status);
      } catch (e) {
        if (e.name === 'AbortError') error = '응답이 늦어요. 잠시 뒤에 다시 물어봐 주세요.';
        else if (e instanceof TypeError) error = '인터넷 연결을 확인해 주세요.'; // fetch는 연결 실패를 TypeError로 알린다
        else { console.error(e); error = GENERIC_ERROR; }
      }
      wait.remove();
      if (answer) {
        bubble('model', answer);
        log.push({ role: 'user', text: question }, { role: 'model', text: answer });
        save();
      } else {
        bubble('model', error, 'cb-err');
        // 대화 기록에 저장되지 않은 질문이라 점선 말풍선과 '전송 실패'로 표시한다
        mine.classList.add('cb-failed');
        // 아직 성공한 대화가 없으면 예시 질문 버튼을 다시 보여 준다
        if (!log.length) $ex.hidden = false;
        // 실패하면 보냈던 질문을 입력창에 되돌려 바로 다시 보낼 수 있게 한다
        // (기다리는 동안 새로 입력한 글이 있으면 그 글을 지우지 않는다)
        if (!$q.value.trim()) $q.value = question;
      }
    } finally {
      // 위에서 어떤 오류가 나도 입력창이 잠긴 채 남지 않게 항상 풀어 준다
      clearTimeout(timer);
      wait.remove(); // 예외로 위의 wait.remove()를 건너뛴 경우를 위한 안전장치 (이미 지웠으면 아무 일 없음)
      busy = false; $send.disabled = false; $q.focus();
    }
  }

  function toggle(open) {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.classList.toggle('on', open);
    if (open) { if (!$log.children.length) draw(); $q.focus(); } else btn.focus();
  }
  btn.onclick = () => toggle(panel.hidden);
  panel.querySelector('.cb-close').onclick = () => toggle(false);
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggle(false); });
  panel.querySelector('.cb-form').addEventListener('submit', (e) => { e.preventDefault(); ask($q.value); });
  $q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask($q.value); }
  });
})();
