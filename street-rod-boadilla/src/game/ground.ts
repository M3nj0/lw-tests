import { bridgeCoordinates, type BridgeSurvey, type Elevation } from '../editor/corridor-profile.ts'
import { mapBounds, tileSize } from '../editor/terrain.ts'

// map.ground already contains the corrected deck. Cache only the small extra
// height of the visible asphalt ribbon so physics never raycasts the scene.
export function createDrivingGround(ground: Elevation, tiles: string[], bridge: BridgeSurvey, top?: Elevation): Elevation {
  const frame = bridgeCoordinates(bridge)
  const span = frame.length + 2 * bridge.approach
  const rows = Math.ceil(span)
  const cols = 8
  const half = bridge.width / 2
  const lifts = new Float32Array((rows + 1) * (cols + 1))
  for (let i = 0; i <= rows; ++i) {
    for (let j = 0; j <= cols; ++j) {
      const point = frame.point(i * span / rows - bridge.approach, (j / cols - .5) * (bridge.width - .02))
      const surface = ground(...point)
      const lift = top ? top(...point) - surface : .075
      if (lift > 0 && lift < .25) lifts[i * (cols + 1) + j] = lift
    }
  }

  const coverage = new Set(tiles)
  return (x, z) => {
    if (x < mapBounds.min || z < mapBounds.min || x >= mapBounds.max || z >= mapBounds.max ||
        !coverage.has(`${Math.floor(x / tileSize)}_${Math.floor(z / tileSize)}`)) return NaN
    const base = ground(x, z)
    if (!Number.isFinite(base) || base === -50) return NaN
    const { distance, offset } = frame.project(x, z)
    const along = distance + bridge.approach
    if (along <= 0 || along >= span || Math.abs(offset) >= half) return base
    const row = along * rows / span, col = (offset + half) * cols / bridge.width
    const i = Math.floor(row), j = Math.floor(col)
    const t = row - i, u = col - j
    const a = i * (cols + 1) + j, b = a + cols + 1
    const lift = (1 - t) * (lifts[a] * (1 - u) + lifts[a + 1] * u)
      + t * (lifts[b] * (1 - u) + lifts[b + 1] * u)
    return base + lift * Math.min(1, along / 4, (span - along) / 4, (half - Math.abs(offset)) / .5)
  }
}
