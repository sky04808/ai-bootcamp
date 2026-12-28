import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { getLive } from './server/live.js'

// 개발 서버에서 /api/live?type=air 같은 주소에 답한다.
const liveApi = (env) => ({
  name: 'live-api',
  configureServer(server) {
    server.middlewares.use('/api/live', async (request, response) => {
      const params = new URL(request.url, 'http://localhost').searchParams
      const result = await getLive(params.get('type'), env, params.has('fresh'))
      response.statusCode = result ? 200 : 404
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      response.end(JSON.stringify(result ?? { message: '없는 자료입니다.' }))
    })
  },
})

export default defineConfig(({ mode }) => ({
  // 셋째 값 ''은 VITE_로 시작하지 않는 이름도 읽는다는 뜻. 읽은 키는 서버 코드에만 넘긴다.
  plugins: [react(), liveApi(loadEnv(mode, process.cwd(), ''))],
}))
