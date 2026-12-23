// 내 컴퓨터에서 시험할 때만 쓰는 서버. Vercel처럼 public/ 화면과 /api/recommend를 함께 띄운다.
// 실행: npm run dev  →  http://localhost:3000
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import recommendHandler from './api/recommend.js';

const PORT = Number(process.env.PORT) || 3000;
// 여기에 적은 파일만 내보낸다 (.env 같은 파일이 새어 나가지 않게)
const FILES = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/deadlines.js': ['deadlines.js', 'text/javascript'],
};

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/api/recommend') {
    const text = await readBody(req);
    Object.defineProperty(req, 'body', { get: () => (text ? JSON.parse(text) : undefined) });
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (data) => {
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(data));
    };
    return recommendHandler(req, res);
  }
  const file = FILES[path];
  if (!file) { res.statusCode = 404; return res.end('Not Found'); }
  res.setHeader('content-type', `${file[1]}; charset=utf-8`);
  return res.end(await readFile(new URL(`./public/${file[0]}`, import.meta.url)));
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
