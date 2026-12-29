import { useState } from 'react'
import { KIND_NAMES, kindNames, show, sourceText } from './format.ts'
import type { SceneKind, SceneSummary } from './types.ts'

const EVENT_TIME = 8 // 모든 장면은 8초가 위험 순간이다
const FILTERS: (SceneKind | 'all')[] = ['all', 'brake', 'close', 'cutin']

type Props = { scenes: SceneSummary[]; selectedId: string; onSelect: (id: string) => void }

export function SceneList({ scenes, selectedId, onSelect }: Props) {
  const [filter, setFilter] = useState<SceneKind | 'all'>('all')
  const matches = (kind: SceneKind | 'all') =>
    scenes.filter((scene) => kind === 'all' || scene.types.includes(kind))

  return (
    <nav className="list" aria-label="위험 장면 목록">
      <div className="filters" role="group" aria-label="종류로 거르기">
        {FILTERS.map((kind) => (
          <button type="button" key={kind} aria-pressed={filter === kind} onClick={() => setFilter(kind)}>
            {kind === 'all' ? '전체' : KIND_NAMES[kind]} {matches(kind).length}
          </button>
        ))}
      </div>
      <ul>
        {matches(filter).map((scene) => (
          <li key={scene.id}>
            <button
              type="button"
              className="card"
              aria-current={scene.id === selectedId}
              onClick={() => onSelect(scene.id)}
            >
              <img src={`${import.meta.env.BASE_URL}scenes/${scene.id}/thumb.jpg`} alt="" width={96} height={72} />
              <span className="card-text">
                <span className="card-kind">
                  {kindNames(scene).join('·')}
                  <strong>{show(scene.headline.value, scene.headline.unit === '초' ? 2 : 1)}{scene.headline.unit}</strong>
                </span>
                <span className="card-title">{scene.title}</span>
                <span className="card-source">{sourceText(scene, EVENT_TIME)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
