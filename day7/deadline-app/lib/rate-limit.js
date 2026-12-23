// 호출 횟수 제한. 서버 메모리에만 세므로 서버가 새로 뜨거나 여러 대로 늘면 따로 센다.
// 그래서 1차 방어일 뿐이고, 최종 안전장치는 Google AI Studio의 무료 등급(또는 월 지출 한도)이다.
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export function createRateLimiter({ perMinute = 5, perDay = 30, totalPerDay = 200 } = {}) {
  let calls = []; // { who, at }
  return function allow(who, now = Date.now()) {
    calls = calls.filter((c) => now - c.at < DAY);
    const mine = calls.filter((c) => c.who === who);
    const lastMinute = mine.filter((c) => now - c.at < MINUTE);
    if (calls.length >= totalPerDay || mine.length >= perDay || lastMinute.length >= perMinute) return false;
    calls.push({ who, at: now });
    return true;
  };
}
