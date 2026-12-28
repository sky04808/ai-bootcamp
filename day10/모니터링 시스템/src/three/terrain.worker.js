import { blur, loadTerrain } from '../lib/geo.js'

// 지형 그림을 읽어 땅 모양에 쓸 높이와, 빛을 받는 방향·음영을 담은 그림을 만든다.
// 칸이 550만 개라 화면이 멈추지 않도록 별도의 일꾼(Web Worker)에서 한다.

const CELL = 30.6 // 한 칸의 실제 길이(m)

async function build() {
  const { terrain, detail } = await loadTerrain('/data/daegu-terrain.png')
  const { columns, rows, heights } = detail
  // 주변보다 낮은 골짜기는 어둡게, 높은 능선은 밝게 보이도록 주변 평균과의 차이를 구한다.
  const near = blur(heights, columns, rows, 5)
  const wide = blur(blur(heights, columns, rows, 16), columns, rows, 16)
  const relief = new Uint8Array(columns * rows * 4)
  for (let row = 0; row < rows; row += 1) {
    const up = Math.max(0, row - 1) * columns
    const down = Math.min(rows - 1, row + 1) * columns
    for (let column = 0; column < columns; column += 1) {
      const left = Math.max(0, column - 1)
      const right = Math.min(columns - 1, column + 1)
      const i = row * columns + column
      // 화면에서 높이를 2배로 보여주므로 기울기도 2배다. (÷ 두 칸 길이 × 2)
      const x = (heights[row * columns + left] - heights[row * columns + right]) / CELL
      const z = (heights[up + column] - heights[down + column]) / CELL
      const length = Math.hypot(x, 1, z)
      const shade = (heights[i] - near[i]) / 50 + (heights[i] - wide[i]) / 260
      relief[i * 4] = 127.5 + (x / length) * 127.5
      relief[i * 4 + 1] = 127.5 + (z / length) * 127.5
      relief[i * 4 + 2] = 127.5 + Math.max(-1, Math.min(1, shade)) * 127.5
      relief[i * 4 + 3] = 255
    }
  }
  self.postMessage({ terrain, relief: { data: relief, width: columns, height: rows } }, [
    terrain.heights.buffer, relief.buffer,
  ])
}

build().catch(() => self.postMessage({ failed: true }))
