import { Vector3, type PerspectiveCamera } from 'three'
import { poses } from '../../characters/pamela.ts'
import type { Starter } from '../starter.ts'

const views = {
  body: { angle: 22, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  front: { angle: 0, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  'front-right': { angle: -32, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  side: { angle: -90, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  wide: { angle: 100, distance: 5.6, height: 1.5, aim: 1, fov: 36 },
  'wide-back': { angle: 215, distance: 6, height: 1.5, aim: 1, fov: 36 },
  'back-left': { angle: 145, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  back: { angle: 180, distance: 4.6, height: 1.15, aim: 1.02, fov: 32 },
  face: { angle: 12, distance: 1.25, height: 1.62, aim: 1.58, fov: 24 },
}

// Development only. `?photo=raised&view=body` shows a pose where the character stands in the game, in its own light.
// A number, as in `?photo=2.95`, plays the start up to that second, with a car that drives off at 3 s.
// `?photo=walk&at=.4` shows that part of her walk in. `wide` and `wide-back` are the views for it.
export function photographCharacter(query: URLSearchParams, starter: Starter, camera: PerspectiveCamera, startDirection: readonly [number, number]) {
  const wanted = query.get('photo') ?? ''
  const view = views[(query.get('view') ?? 'body') as keyof typeof views] ?? views.body
  const time = Number.parseFloat(wanted)
  const place = starter.figure.group.position.clone()
  if (wanted === 'walk') {
    // `?photo=walk&at=.4` shows that part of her walk in.
    const part = Number.parseFloat(query.get('at') ?? '0')
    starter.reset()
    for (let progress = 0; progress < part; progress += 1 / 150) starter.update({ name: 'greet', progress }, 1 / 60, camera.position, place)
    starter.update({ name: 'greet', progress: part }, 1 / 60, camera.position, place)
  } else if (Number.isFinite(time)) {
    // The car waits behind the line and then drives off, so she turns after it.
    const [dx, dz] = startDirection
    const car = (t: number) => {
      const gone = Math.max(0, t - 3), ahead = -4 + 3 * gone * gone, right = 3.6
      return new Vector3(place.x + dx * ahead - dz * right, place.y, place.z + dz * ahead + dx * right)
    }
    starter.reset()
    for (let t = 0; t < time; t += 1 / 60) starter.update({ name: 'start', time: t }, 1 / 60, car(t), place)
    starter.update({ name: 'start', time }, 1 / 60, car(time), place)
  } else {
    const name = wanted in poses ? wanted as keyof typeof poses : 'idle'
    starter.freeze({ pose: poses[name], face: name === 'idle' || name === 'ready' ? 'smile' : 'laugh' }, 1.5)
  }
  const { x, y, z } = place

  // The views are framed for her drawn height.
  const size = starter.figure.scale
  const angle = starter.home + view.angle * Math.PI / 180
  camera.fov = view.fov
  camera.updateProjectionMatrix()
  camera.position.set(x + Math.sin(angle) * view.distance * size, y + view.height * size, z + Math.cos(angle) * view.distance * size)
  camera.lookAt(x, y + view.aim * size, z)
}
