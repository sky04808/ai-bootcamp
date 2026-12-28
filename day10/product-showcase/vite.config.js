import { statSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  define: {
    // 진행률(%)을 계산하려면 모델 파일의 전체 크기를 알아야 한다.
    // 서버가 파일을 압축해 보내면 크기를 잘못 알려줄 수 있어서 여기서 직접 잰다.
    __MODEL_BYTES__: statSync(new URL('./public/models/sunglasses.glb', import.meta.url)).size,
  },
})
