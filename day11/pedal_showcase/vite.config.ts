import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // 원본 데이터는 파일이 크고 많아서 변경 감시에서 뺀다
    watch: { ignored: ['**/raw/**', '**/experiment/**'] },
  },
})
