// Vercel 서버리스 함수: POST /api/recommend
// 브라우저 대신 Claude API를 부른다. API 키는 이 서버 코드에서만 읽는다.
import { recommend } from '../lib/agent.js';
import { cleanDeadlines } from '../lib/validate.js';
import { createRateLimiter } from '../lib/rate-limit.js';
import { todayInKorea } from '../public/deadlines.js';

export const config = { maxDuration: 30 };
const TIMEOUT_MS = 25_000; // Vercel이 함수를 끊기 전에 먼저 멈추고 안내 문구를 보낸다
const FAIL_MESSAGE = '추천을 만들지 못했어요. 잠시 뒤에 다시 시도해 주세요.';

const allow = createRateLimiter();

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'POST로만 부를 수 있습니다.' });
  }
  // 다른 사이트의 폼이 몰래 보내는 요청은 application/json을 쓸 수 없다
  if (!req.headers['content-type']?.startsWith('application/json')) {
    return res.status(415).json({ error: 'JSON 형식으로 보내야 합니다.' });
  }

  let body;
  try {
    body = req.body; // JSON이 깨져 있으면 Vercel이 여기서 오류를 낸다
  } catch {
    return res.status(400).json({ error: '요청 형식이 올바르지 않습니다.' });
  }
  const { deadlines, error } = cleanDeadlines(body?.deadlines);
  if (error) return res.status(400).json({ error });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY 환경 변수가 없습니다.');
    return res.status(500).json({ error: '서버 설정이 끝나지 않았어요. 관리자에게 알려 주세요.' });
  }

  const ip = req.headers['x-real-ip'] ?? 'local';
  if (!allow(ip)) {
    return res.status(429).json({ error: '추천을 너무 많이 요청했어요. 1분 뒤에도 안 되면 내일 다시 시도해 주세요.' });
  }

  // 실행 기록: 과목이나 할 일 내용은 남기지 않고 id와 개수만 남긴다
  const started = Date.now();
  const trace = [];
  const log = (text) => {
    const time = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Asia/Seoul' });
    trace.push(`[${time}] ${text}`);
    console.log(trace.at(-1));
  };

  log(`추천 요청 시작 (마감 ${deadlines.length}개)`);
  try {
    const picks = await recommend({
      deadlines, today: todayInKorea(), apiKey, log, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    log(`완료: 추천 ${picks.length}개, ${Date.now() - started}ms`);
    return res.status(200).json({ picks, trace });
  } catch (err) {
    log(`오류: 추천 실패, ${Date.now() - started}ms`);
    console.error(err.message); // 자세한 원인은 서버 기록에만 남긴다
    return res.status(502).json({ error: FAIL_MESSAGE });
  }
}
