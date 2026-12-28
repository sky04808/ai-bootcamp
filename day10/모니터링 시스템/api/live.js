import { getLive } from '../server/live.js'

// Vercel에 배포했을 때 /api/live 주소를 맡는다. 개발 중에는 vite.config.js가 같은 일을 한다.
export default async function handler(request, response) {
  const result = await getLive(String(request.query.type), process.env)
  response.setHeader('Cache-Control', 's-maxage=60')
  response.status(result ? 200 : 404).json(result ?? { message: '없는 자료입니다.' })
}
