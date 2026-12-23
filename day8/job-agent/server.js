// 내 컴퓨터에서만 열리는 화면. 실행: npm start → http://localhost:3100
import { createServer } from 'node:http';
import { createApp } from './lib/app.js';

const PORT = Number(process.env.PORT) || 3100;
createServer(createApp({ root: new URL('./', import.meta.url) }))
  .listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT} 을 여세요. 끝내려면 Ctrl+C`));
