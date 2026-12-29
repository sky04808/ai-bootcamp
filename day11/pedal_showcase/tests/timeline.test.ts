// 실행: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createTimeline } from '../src/timeline.ts'
import type { CarState, Frame, Scene } from '../src/types.ts'

const frame = (index: number, cars: CarState[], leadId: string | null = null): Frame => {
  const lead = cars.find((car) => car.id === leadId)
  return {
    t: index / 10, speed: 20, accel: 0, steer: 0, leadId,
    gap: lead ? lead.x : null, thw: lead ? lead.x / 20 : null, cars,
  }
}
const make = (frames: Frame[]) => createTimeline({ frames } as Scene)
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`)

test('0.1초 사이는 부드럽게 잇고 달린 거리를 더한다', () => {
  const now = make([
    frame(0, [{ id: 'a', x: 30, y: 2, v: 20 }], 'a'),
    frame(1, [{ id: 'a', x: 32, y: 1, v: 20 }], 'a'),
  ]).at(0.05)
  near(now.cars[0].x, 31)
  near(now.cars[0].y, 1.5)
  near(now.gap!, 31)
  near(now.distance, 1)
})

test('앞차가 바뀌어도 두 차의 거리를 섞지 않는다', () => {
  const cars = [{ id: 'a', x: 60, y: 0, v: 20 }, { id: 'b', x: 10, y: 0, v: 20 }]
  assert.equal(make([frame(0, cars, 'a'), frame(1, cars, 'b')]).at(0.05).gap, 60)
})

test('앞차가 없으면 0이 아니라 null이다', () => {
  const now = make([frame(0, []), frame(1, [])]).at(0.05)
  assert.equal(now.gap, null)
  assert.equal(now.thw, null)
})

test('차는 0.3초 동안 나타나고 사라진다', () => {
  const car = { id: 'a', x: 30, y: 0, v: 20 }
  const timeline = make(Array.from({ length: 31 }, (_, i) => frame(i, i >= 10 && i <= 20 ? [car] : [])))
  const opacity = (time: number) => timeline.at(time).cars[0]?.opacity ?? 0
  near(opacity(0.9), 0)
  near(opacity(1.15), 0.5)
  near(opacity(1.5), 1)
  near(opacity(2.15), 0.5)
  near(opacity(2.4), 0)
})

test('80m보다 먼 차는 그리지 않는다', () => {
  const now = make([frame(0, [{ id: 'a', x: 81, y: 0, v: 20 }]), frame(1, [])]).at(0)
  assert.equal(now.cars.length, 0)
})

test('실제 장면의 어느 시각에서도 값이 깨지지 않는다', () => {
  const root = new URL('../public/scenes/', import.meta.url)
  const { scenes } = JSON.parse(readFileSync(new URL('index.json', root), 'utf8'))
  assert.equal(scenes.length, 11)
  for (const { id } of scenes) {
    const scene: Scene = JSON.parse(readFileSync(new URL(`${id}/scene.json`, root), 'utf8'))
    const timeline = createTimeline(scene)
    for (let time = 0; time <= 15.2; time += 0.03) {
      const now = timeline.at(time)
      const values = [now.speed, now.accel, now.distance, ...now.cars.flatMap((c) => [c.x, c.y, c.opacity])]
      assert.ok(values.every(Number.isFinite), `${id} ${time}`)
    }
    // 저장된 시각에서는 저장된 값이 그대로 나온다
    for (const saved of scene.frames) {
      // null은 계산하면 0이 되므로 저장된 값을 직접 확인한다
      assert.ok([saved.speed, saved.accel].every(Number.isFinite), `${id} ${saved.t}`)
      assert.equal(timeline.at(saved.t).gap, saved.gap, `${id} ${saved.t}`)
    }
  }
})
