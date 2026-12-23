// 명령 뒤에 붙인 --engine, --model, --times를 읽는다.
import { parseArgs } from 'node:util';

export function readOptions(args, env = process.env) {
  const { values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      engine: { type: 'string', default: 'claude' },
      model: { type: 'string' },
      times: { type: 'string', default: '1' },
      draft: { type: 'boolean' },
    },
  });
  if (values.engine === 'gemini' && !env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY가 없습니다. .env 파일을 확인하세요.');
  return { engine: values.engine, model: values.model, times: Number(values.times) || 1, apiKey: env.GEMINI_API_KEY };
}
