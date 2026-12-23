// HTML에서 필요한 부분을 찾는다. 닫는 표시가 없는 글이 와도 멈추지 않게 앞에서부터 한 번만 훑는다.

/** <!-- 주석 -->을 지운다. 닫지 않은 주석은 끝까지 지운다 */
export function removeComments(text) {
  const [first, ...rest] = text.split('<!--');
  return first + rest.map((part) => (part.includes('-->') ? part.slice(part.indexOf('-->') + 3) : '')).join('');
}

/** names에 적은 태그를 차례로 찾아 { start, end, open, inner }로 돌려준다. last면 마지막 닫는 태그까지 본다 */
export function* findBlocks(html, names, { last = false } = {}) {
  const lower = html.replace(/[A-Z]/g, (c) => c.toLowerCase()); // 글자 수가 바뀌지 않게 영문만 바꾼다
  const opening = new RegExp(`<(${names.join('|')})(?=[\\s/>])[^<>]*>`, 'g');
  const unclosed = new Set();
  for (let match = opening.exec(lower); match; match = opening.exec(lower)) {
    const [open, name] = match;
    if (unclosed.has(name)) continue;
    const from = match.index + open.length;
    const close = last ? lower.lastIndexOf(`</${name}`) : lower.indexOf(`</${name}`, from);
    if (close < from) { unclosed.add(name); continue; }
    const closed = lower.indexOf('>', close);
    const end = closed < 0 ? html.length : closed + 1;
    yield { start: match.index, end, open, inner: html.slice(from, close) };
    opening.lastIndex = end;
  }
}

export function removeBlocks(html, names) {
  let text = '';
  let at = 0;
  for (const { start, end } of findBlocks(html, names)) {
    text += `${html.slice(at, start)} `;
    at = end;
  }
  return text + html.slice(at);
}
