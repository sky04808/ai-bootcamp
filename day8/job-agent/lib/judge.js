// AI의 판단을 코드로 확인하는 규칙. AI를 부르지 않아 같은 입력이면 항상 같은 결과가 나온다.
export const MATCHES = ['직접', '관련', '없음']; // AI가 요소마다 고르는 값
export const KINDS = ['필수', '우대'];

// 채용 사이트의 글에는 눈에 보이지 않는 글자가 섞여 있어 비교하기 전에 지운다
const HIDDEN = /[\u00ad\u200b-\u200f\u2060\ufeff]/g;
export const removeHidden = (text) => String(text ?? '').replace(HIDDEN, '');

const squash = (text) => removeHidden(text).normalize('NFC').replace(/\s+/g, ' ').trim();

/** quote가 text에 그대로 들어 있는지 본다 (띄어쓰기와 줄바꿈 개수 차이는 무시) */
export function hasQuote(text, quote) {
  const wanted = squash(quote);
  return wanted.length >= 2 && squash(text).includes(wanted);
}

/** AI가 댄 근거 중 카드에 정말 있는 것만 남긴다 */
export function realEvidence(evidence, cards) {
  if (!Array.isArray(evidence)) return [];
  return evidence.flatMap((item) => {
    const card = cards.find((c) => c.id === item?.card);
    if (!card || !hasQuote(card.text, item.quote)) return [];
    return [{ card: card.id, quote: squash(item.quote), project: card.project, title: card.title, source: card.source }];
  });
}

/** 요소 하나의 근거를 확인한다. 카드에서 확인되지 않은 '직접'은 '관련'으로 낮춘다 */
export function checkPart({ need, tech, match, evidence }, cards) {
  const found = match === '없음' ? [] : realEvidence(evidence, cards);
  const unproven = match !== '없음' && found.length === 0;
  return { need: squash(need).slice(0, 100), tech: tech === true, match: unproven ? '관련' : match, evidence: found, unproven };
}

/** 요소별 결과로 조건의 판단을 정한다 */
export function decideStatus(personal, parts) {
  if (parts.some((p) => p.tech && p.match === '없음')) return '부족'; // 요구한 기술을 쓴 적이 없다 ("React 경력 3년"도 마찬가지)
  if (personal) return '확인 필요'; // 카드에 적지 않는 조건이라 사람이 확인한다
  if (parts.every((p) => p.match === '직접')) return '충족';
  return parts.every((p) => p.match === '없음') ? '부족' : '확인 필요';
}

/** 조건별 판단을 모아 공고를 분류한다 */
export function classify(requirements) {
  const must = requirements.filter((r) => r.kind === '필수');
  if (must.some((r) => r.status === '부족')) return '준비 필요';
  // 필수 조건을 하나도 찾지 못했으면 "모두 충족"이라고 할 수 없다
  if (must.length === 0 || must.some((r) => r.status !== '충족')) return '확인 후 지원';
  return '지원 추천';
}
