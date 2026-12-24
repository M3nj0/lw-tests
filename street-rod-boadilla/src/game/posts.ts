// Everything thin and upright that stands along a track, as obstacles: signs, lamps, masts and trees, with the low garden walls of the exported map.
import type { Fixture } from '../editor/corridor-furniture.ts'
import type { Elevation } from '../editor/corridor-profile.ts'
import type { Point } from '../editor/roads.ts'
import { crownWidth, trunkRadius, type GardenWall, type TileLamp } from '../editor/standing.ts'
import type { Obstacles } from './collision.ts'
import { builtReach } from './walls.ts'

export type PlantedTree = { x: number; z: number; height: number; species: number; tile?: string }
// Where the map draws an obstacle, for whoever has to move it.
export type Drawn = { what: 'lamp' | 'tree'; point: Point; tile?: string; base: number }

// Metres of a tree below which its trunk gives way.
export const youngest = 5

export type Standing = { fixtures: readonly Fixture[]; lamps: readonly (TileLamp & { tile: string })[]; walls: readonly GardenWall[]; trees: readonly PlantedTree[] }

// Whether a place lies within reach of a line. Its points are at most a few metres apart.
export function alongLine(line: readonly Point[], reach = builtReach) {
  const size = reach, cells = new Map<string, Point[]>(), key = (x: number, z: number) => `${Math.floor(x / size)}_${Math.floor(z / size)}`
  for (const point of line) {
    const at = key(...point), list = cells.get(at)
    if (list) list.push(point)
    else cells.set(at, [point])
  }
  return (x: number, z: number) => {
    for (const dx of [-size, 0, size]) for (const dz of [-size, 0, size]) {
      if (cells.get(key(x + dx, z + dz))?.some(([px, pz]) => Math.hypot(px - x, pz - z) < reach)) return true
    }
    return false
  }
}

// Make them solid. Returns the models that exist already, and where the map draws the rest.
export function addPosts(obstacles: Obstacles, { fixtures, lamps, walls, trees }: Standing, road: readonly Point[], ground: Elevation) {
  const close = alongLine(road), models = new Map<number, Fixture['model']>(), drawn = new Map<number, Drawn>()
  for (const { kind, point, radius, height, model, crown } of fixtures) {
    const base = ground(...point)
    models.set(obstacles.add({ kind, at: point, radius, base, bottom: 0, top: height, crown }), model)
  }
  for (const { point, base, height, radius, tile } of lamps) if (close(...point)) {
    drawn.set(obstacles.add({ kind: 'tallLamp', at: point, radius, base, bottom: 0, top: height }), { what: 'lamp', point, tile, base })
  }
  for (const { x, z, height, species, tile } of trees) if (close(x, z)) {
    const base = ground(x, z)
    drawn.set(obstacles.add({
      kind: height < youngest ? 'youngTree' : 'tree', at: [x, z], radius: trunkRadius(height, species), base, bottom: 0, top: height, crown: crownWidth(height, species),
    }), { what: 'tree', point: [x, z], tile, base })
  }
  // Garden walls that follow each other are one wall for a car that rubs along them.
  const runs: { ends: Point[]; run: number }[] = []
  for (const { from, to, width, bottom, top } of walls) if (close((from[0] + to[0]) / 2, (from[1] + to[1]) / 2)) {
    const meets = ([x, z]: Point) => [from, to].some(([ax, az]) => Math.hypot(ax - x, az - z) < 1)
    const neighbour = runs.find(({ ends }) => ends.some(meets)), run = neighbour?.run ?? obstacles.run()
    obstacles.add({ kind: 'parapet', at: from, to, radius: width / 2, base: bottom, bottom: -.5, top: top - bottom, run })
    if (neighbour) neighbour.ends.push(from, to)
    else runs.push({ ends: [from, to], run })
  }
  return { models, drawn }
}
