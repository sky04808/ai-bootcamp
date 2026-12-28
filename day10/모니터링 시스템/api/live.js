import { getLive } from '../server/live.js'

// Vercel에 배포했을 때 /api/live 주소를 맡는다. 개발 중에는 vite.config.js가 같은 일을 한다.
export default async function handler(request, response) {
  const { type, fresh } = request.query
  const result = await getLive(String(type), process.env, fresh !== undefined)
  // CCTV는 호출 한도가 작아 오래 저장해 두고 여러 사람이 나눠 쓴다.
  let seconds = 60
  if (type === 'cctv') seconds = result.source === 'live' && fresh === undefined ? 86400 : 3600
  response.setHeader('Cache-Control', `s-maxage=${seconds}`)
  response.status(result ? 200 : 404).json(result ?? { message: '없는 자료입니다.' })
}
