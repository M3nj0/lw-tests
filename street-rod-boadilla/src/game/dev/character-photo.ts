import type { PerspectiveCamera } from 'three'
import { poses } from '../../characters/pamela.ts'
import { startMoment, type Starter } from '../starter.ts'

const views = {
  body: { angle: 22, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  front: { angle: 0, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  'front-right': { angle: -32, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  side: { angle: -90, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  'back-left': { angle: 145, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  back: { angle: 180, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  face: { angle: 12, distance: 1.25, height: 1.62, aim: 1.58, fov: 24 },
}

// Development only. `?photo=raised&view=body` shows a pose where the character stands in the game, in its own light.
// A number, as in `?photo=2.95`, shows that second of the start.
export function photographCharacter(query: URLSearchParams, starter: Starter, camera: PerspectiveCamera) {
  const wanted = query.get('photo') ?? ''
  const view = views[(query.get('view') ?? 'body') as keyof typeof views] ?? views.body
  const time = Number.parseFloat(wanted)
  if (Number.isFinite(time)) {
    for (let t = Math.max(0, time - 1.2); t < time; t += 1 / 60) starter.freeze(startMoment(t))
    starter.freeze(startMoment(time))
  } else {
    const name = wanted in poses ? wanted as keyof typeof poses : 'idle'
    starter.freeze({ pose: poses[name], face: name === 'idle' || name === 'ready' ? 'smile' : 'laugh' }, 1.5)
  }
  const { x, y, z } = starter.figure.group.position
  // The views are framed for her drawn height.
  const size = starter.figure.scale
  const angle = starter.home + view.angle * Math.PI / 180
  camera.fov = view.fov
  camera.updateProjectionMatrix()
  camera.position.set(x + Math.sin(angle) * view.distance * size, y + view.height * size, z + Math.cos(angle) * view.distance * size)
  camera.lookAt(x, y + view.aim * size, z)
}
