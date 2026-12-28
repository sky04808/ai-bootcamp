import { useEffect, useRef, useState } from 'react'

export default function CctvPlayer({ url, name }) {
  const video = useRef()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const element = video.current
    let isActive = true
    let player
    setFailed(false)
    // 영상 재생 도구는 용량이 커서 CCTV를 열 때만 불러온다.
    import('hls.js').then(({ default: Hls }) => {
      if (!isActive) return
      if (Hls.isSupported()) {
        player = new Hls()
        player.on(Hls.Events.ERROR, (_, error) => error.fatal && setFailed(true))
        player.loadSource(url)
        player.attachMedia(element)
      } else {
        element.src = url // 아이폰 Safari는 그대로 재생할 수 있다
      }
    }, () => isActive && setFailed(true))
    return () => {
      isActive = false
      player?.destroy()
    }
  }, [url])

  return (
    <>
      <video ref={video} className="video" aria-label={`${name} 실시간 영상`} autoPlay muted playsInline controls onError={() => setFailed(true)} />
      {failed && <p className="note">영상을 불러오지 못했습니다. 잠시 뒤 다시 눌러 주세요.</p>}
    </>
  )
}
