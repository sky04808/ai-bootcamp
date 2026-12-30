import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// 글꼴은 함께 묶어 올린다. 쓰는 글자가 든 조각만 내려받는다
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
