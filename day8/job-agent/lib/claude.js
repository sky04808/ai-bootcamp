// Claude Code(claude -p)를 불러 정해진 형식의 답을 받는다. API 키 대신 이 컴퓨터의 Claude Code 로그인을 쓴다.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

export const DEFAULT_MODEL = 'sonnet';

/** 로그인 사용량만 쓰도록 결제되는 API 키를 빼고, 필요 없는 다른 키도 넘기지 않는다 */
export function safeEnv(env) {
  const { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, GEMINI_API_KEY, ...rest } = env;
  return rest;
}

/** claude -p의 출력에서 답을 꺼낸다 */
export function readAnswer(stdout) {
  let data;
  try {
    data = JSON.parse(stdout.trim().split('\n').at(-1)); // 이미지를 보내면 여러 줄이 오고 마지막 줄이 답이다
  } catch {
    throw new Error('Claude Code의 답을 읽지 못했습니다. claude 로그인 상태를 확인하세요.');
  }
  if (data.is_error || !data.structured_output) {
    throw new Error(`Claude Code 오류: ${String(data.result || data.subtype || '이유 없음').slice(0, 200)}`);
  }
  // cost는 실제 청구액이 아니라, 사용량을 API 요금으로 환산해 비교하는 값이다
  return { output: data.structured_output, cost: data.total_cost_usd ?? 0 };
}

/** 이미지가 있으면 글과 함께 한 메시지로 묶는다 */
const imageMessage = (images, text) => JSON.stringify({
  type: 'user',
  message: {
    role: 'user',
    content: [...images.map(({ type, data }) => ({ type: 'image', source: { type: 'base64', media_type: type, data } })), { type: 'text', text }],
  },
}) + '\n';

export function callClaude({ system, prompt, schema, images = [], model = DEFAULT_MODEL, signal }) {
  const args = [
    '-p', '--model', model,
    '--tools=',               // 파일 읽기나 명령 실행 도구를 주지 않는다
    '--safe-mode', '--strict-mcp-config', // 내 설정, 훅, 메모리, MCP 서버를 쓰지 않는다
    '--no-session-persistence',
    '--system-prompt', system,
    ...(images.length > 0 ? ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'] : ['--output-format', 'json']),
    '--json-schema', JSON.stringify(schema),
  ];
  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, { cwd: tmpdir(), env: safeEnv(process.env), signal, windowsHide: true });
    const out = [];
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.resume();
    child.on('error', (error) => reject(error.code === 'ENOENT' ? new Error('Claude Code가 설치되어 있지 않습니다.') : error));
    child.on('close', () => {
      try { resolve(readAnswer(Buffer.concat(out).toString('utf8'))); } catch (error) { reject(error); }
    });
    child.stdin.on('error', () => {}); // 먼저 끝난 경우의 오류는 위에서 처리한다
    child.stdin.end(images.length > 0 ? imageMessage(images, prompt) : prompt);           // 공고와 카드는 명령줄이 아니라 표준 입력으로 보낸다
  });
}
