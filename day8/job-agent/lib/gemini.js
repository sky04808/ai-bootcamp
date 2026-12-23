// Gemini API를 부른다.
import { setTimeout } from 'node:timers/promises';

const MODEL = 'gemini-3.5-flash-lite';
const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const MAX_TOKENS = 8000; // 답 길이 제한 (모델이 생각하는 분량도 포함)
const MAX_RETRIES = 2;

export async function callGemini({ system, contents, tools, apiKey, signal, fetchFn = fetch, waitMs = 3000 }) {
  const send = () => fetchFn(API_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      tools: [{ functionDeclarations: tools }],
      toolConfig: { functionCallingConfig: { mode: 'VALIDATED' } }, // 도구 입력을 정한 형식에 맞추게 한다
      generationConfig: { maxOutputTokens: MAX_TOKENS, thinkingConfig: { thinkingLevel: 'MEDIUM' } },
    }),
    signal,
  });
  let res = await send();
  for (let retry = 1; retry <= MAX_RETRIES && (res.status === 503 || res.status === 429); retry += 1) {
    // 서버가 바쁘거나(503) 분당 한도를 넘은(429) 경우라 기다렸다가 다시 부른다
    await setTimeout(res.status === 429 ? waitMs * 7 : waitMs * retry, undefined, { signal });
    res = await send();
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const error = new Error(`Gemini API ${res.status} ${body?.error?.status ?? ''}`.trim());
    error.status = res.status;
    throw error;
  }
  const data = await res.json();
  const candidate = data.candidates?.[0];
  if (!candidate) throw new Error(`Gemini가 답하지 않음 (${data.promptFeedback?.blockReason ?? '이유 없음'})`);
  return { parts: candidate.content?.parts ?? [], finishReason: candidate.finishReason };
}
