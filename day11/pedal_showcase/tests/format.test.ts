import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { eventText, kindNames, show, sourceText } from '../src/format.ts'

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(`../public/scenes/${path}`, import.meta.url), 'utf8'))

test('값이 없으면 —, 아주 작은 음수는 0으로 쓴다', () => {
  assert.equal(show(null, 1), '—')
  assert.equal(show(-0.04, 1), '0.0')
  assert.equal(show(-3.2, 1), '-3.2')
})

test('대표 종류가 맨 앞에 온다', () => {
  assert.deepEqual(kindNames({ id: 'cutin-02', types: ['close', 'cutin'] }), ['끼어들기', '짧은 차간'])
})

test('위험 순간의 설명과 원본 위치', () => {
  const cutin = read('cutin-02/scene.json')
  assert.equal(eventText(cutin), '끼어들기·짧은 차간 · 앞차와 10.8m · 차간 0.42초')
  assert.equal(sourceText(cutin, 8), '2018-08-03 10:35 주행의 12분\u00a038초')
  assert.match(eventText(read('brake-01/scene.json')), /^급감속 · 감속도 -3\.2m\/s² · 앞차와/)
})

test('모든 장면의 위험 순간은 8초다', () => {
  // 목록은 scene.json을 받지 않고 8초로 원본 위치를 계산한다
  for (const { id } of read('index.json').scenes) assert.equal(read(`${id}/scene.json`).eventTime, 8)
})
