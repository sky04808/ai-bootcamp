// 밖에서 들어온 값(브라우저 요청, AI의 답)을 검사하는 함수
import { isValidDate } from '../public/deadlines.js';

export const MAX_PICKS = 3;
export const MAX_DEADLINES = 50;
export const MAX_REASON = 100;
const MAX_TEXT = 60;
const SIZES = ['작음', '보통', '큼'];

/** 브라우저가 보낸 마감 목록을 검사하고, AI에 필요한 칸만 남긴다 (메모 등은 버린다) */
export function cleanDeadlines(input) {
  if (!Array.isArray(input)) return { error: '마감 목록이 올바르지 않습니다.' };
  if (input.length === 0) return { error: '남은 마감이 없습니다. 먼저 마감을 추가해 주세요.' };
  if (input.length > MAX_DEADLINES) return { error: `마감은 ${MAX_DEADLINES}개까지만 추천할 수 있습니다.` };

  const ids = new Set();
  const deadlines = [];
  for (const item of input) {
    const okText = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_TEXT;
    const ok = item && Number.isSafeInteger(item.id) && item.id > 0 && !ids.has(item.id)
      && okText(item.subject) && okText(item.title) && isValidDate(item.due) && SIZES.includes(item.size);
    if (!ok) return { error: '마감 목록에 올바르지 않은 항목이 있습니다.' };
    ids.add(item.id);
    deadlines.push({ id: item.id, subject: item.subject, title: item.title, due: item.due, size: item.size });
  }
  return { deadlines };
}

/**
 * AI가 고른 항목 하나를 검사한다. 문제가 있으면 이유를, 없으면 null을 돌려준다.
 * 이 이유는 AI에게 다시 전달되어 스스로 고치게 한다.
 */
export function pickProblem(pick, deadlines, picksSoFar) {
  if (!pick || !Number.isSafeInteger(pick.id)) return 'id는 정수여야 합니다.';
  if (typeof pick.reason !== 'string' || pick.reason.trim() === '') return 'reason에 이유를 한 줄로 써야 합니다.';
  if (pick.reason.length > MAX_REASON) return `reason은 ${MAX_REASON}자 이내여야 합니다.`;
  if (!deadlines.some((d) => d.id === pick.id)) return `id ${pick.id}는 목록에 없습니다.`;
  if (picksSoFar.some((p) => p.id === pick.id)) return `id ${pick.id}는 이미 골랐습니다.`;
  if (picksSoFar.length >= MAX_PICKS) return `추천은 ${MAX_PICKS}개까지만 할 수 있습니다.`;
  return null;
}
