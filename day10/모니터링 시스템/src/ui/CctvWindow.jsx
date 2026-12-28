import { useEffect, useRef, useState } from 'react'

const WAIT = 20 // 이 시간(초) 안에 첫 화면이 나오지 않으면 실패로 본다

// 화면 가운데에 뜨는 CCTV 영상 창
//   loading   : CCTV 목록을 받는 중인지
//   onRefresh : 영상이 재생되지 않을 때 새 주소를 받아 오는 함수
export default function CctvWindow({ item, loading, message, onRefresh, onClose }) {
  const { url, name, district, lon, lat } = item
  const video = useRef()
  const closeButton = useRef()
  const retried = useRef(false) // 새 주소는 창을 연 동안 한 번만 받는다
  const [state, setState] = useState('connecting') // 'connecting', 'playing', 'failed'
  const [turn, setTurn] = useState(0) // 새 주소를 받은 뒤 다시 연결하게 한다

  useEffect(() => {
    const before = document.activeElement
    closeButton.current.focus()
    const press = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', press)
    return () => {
      window.removeEventListener('keydown', press)
      before?.focus?.()
    }
  }, [onClose])

  useEffect(() => {
    if (!url) return undefined
    const element = video.current
    let isActive = true
    let player
    let timer
    setState('connecting')

    const fail = async () => {
      if (!isActive) return
      isActive = false
      clearTimeout(timer)
      player?.destroy()
      if (retried.current) {
        setState('failed')
        return
      }
      retried.current = true
      setState('connecting')
      const list = await onRefresh()
      const next = list?.items?.find((one) => one.id === item.id)?.url
      if (next && next !== url) setTurn((count) => count + 1)
      else setState('failed') // 주소가 그대로면 카메라 쪽 문제다
    }
    const play = () => {
      if (!isActive) return
      clearTimeout(timer)
      setState('playing')
    }
    element.addEventListener('loadeddata', play)
    element.addEventListener('error', fail)
    timer = setTimeout(fail, WAIT * 1000)

    // 영상 재생 도구는 용량이 커서 CCTV를 열 때만 불러온다.
    import('hls.js').then(({ default: Hls }) => {
      if (!isActive) return
      if (Hls.isSupported()) {
        player = new Hls()
        player.on(Hls.Events.ERROR, (_, error) => error.fatal && fail())
        player.loadSource(url)
        player.attachMedia(element)
      } else {
        element.src = url // 아이폰 Safari는 그대로 재생할 수 있다
      }
    }, fail)
    return () => {
      isActive = false
      clearTimeout(timer)
      element.removeEventListener('loadeddata', play)
      element.removeEventListener('error', fail)
      player?.destroy()
      element.removeAttribute('src')
    }
  }, [url, turn, item.id, onRefresh])

  let notice = null
  if (!url && !loading) notice = message ? `CCTV 목록을 받지 못했습니다: ${message}` : '이 CCTV는 위치만 있고 영상은 없습니다.'
  else if (state === 'failed') notice = '영상을 불러오지 못했습니다. 카메라가 점검 중일 수 있습니다.'
  else if (!url || state === 'connecting') notice = '영상 연결 중....'

  return (
    <section className="cctv-window" role="dialog" aria-label={`${name} CCTV 영상`}>
      <div className="cctv-head">
        <div>
          <h2>{name}</h2>
          <p>대구 {district} · 위도 {lat.toFixed(4)}, 경도 {lon.toFixed(4)}</p>
        </div>
        <button ref={closeButton} type="button" aria-label="영상 닫기" onClick={onClose}>✕</button>
      </div>
      <div className="cctv-screen">
        <video ref={video} aria-label={`${name} 실시간 영상`} autoPlay muted playsInline controls={state === 'playing'} />
        {notice && <p role="status">{notice}</p>}
      </div>
    </section>
  )
}
