import * as THREE from 'three'
import type { Elevation, Footprint, Frontage } from './corridor-profile.ts'
import type { Point } from './roads.ts'

type BuildingPart = { rings: Point[][]; floors: number; roof?: [number, number, number][][]; portalEdge?: number }
export type CorridorBuilding = { id: string; parts: BuildingPart[] }
type BlockTile = {
  buildings: CorridorBuilding[]
  remove: { count: number; ranges: [number, number][] }[]
}
export type CorridorBlocks = Record<string, BlockTile>

// The exporter batches triangles by finish, preserving cadastral order inside each batch.
export function removeSourceBuildings(model: THREE.Group, ...tiles: BlockTile[]) {
  const batches = model.getObjectByName('Buildings')
  if (!batches) throw new Error('Missing source buildings')
  const meshes: THREE.Mesh[] = []
  batches.traverse(child => { if (child instanceof THREE.Mesh) meshes.push(child) })
  for (const tile of tiles) {
    if (meshes.length !== tile.remove.length) throw new Error('Building batches changed')
    for (const [i, mesh] of meshes.entries()) {
      const { count, ranges } = tile.remove[i]
      const indices = mesh.geometry.index
      if (!indices || indices.count !== count) throw new Error('Building indices changed')
      let previous = 0
      for (const [first, end] of ranges) {
        if (first < previous || end <= first || end > count || first % 3 !== 0 || end % 3 !== 0) {
          throw new Error('Invalid building triangle range')
        }
        previous = end
      }
    }
  }
  const finishRanges = meshes.map((_, i) => tiles.flatMap(tile => tile.remove[i].ranges).sort((a, b) => a[0] - b[0]))
  if (finishRanges.some(ranges => ranges.some(([first], i) => i > 0 && first < ranges[i - 1][1]))) {
    throw new Error('Overlapping building triangle ranges')
  }
  for (const [i, mesh] of meshes.entries()) {
    const ranges = finishRanges[i]
    if (!ranges.length) continue
    const indices = mesh.geometry.index!
    let start = 0
    const kept: number[] = []
    for (const [first, end] of ranges) {
      for (; start < first; start++) kept.push(indices.getX(start))
      start = end
    }
    for (; start < indices.count; start++) kept.push(indices.getX(start))
    if (kept.length) mesh.geometry.setIndex(kept)
    else mesh.visible = false
  }
}

type Detail = { matrix: THREE.Matrix4; color: THREE.Color }
type Finish = 'plain' | 'brick' | 'lattice'

function outerNormal(a: Point, b: Point, ring: Point[]) {
  const winding = ring.reduce((area, p, i) => {
    const next = ring[(i + 1) % ring.length]
    return area + p[0] * next[1] - next[0] * p[1]
  }, 0)
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const length = Math.hypot(dx, dz) || 1
  const orientation = Math.sign(winding) || 1
  return { length, direction: [dx / length, dz / length] as Point, out: [orientation * dz / length, -orientation * dx / length] as Point }
}

function facadeMaterial(finish: Finish) {
  const material = new THREE.MeshLambertMaterial()
  if (finish === 'plain') return material
  material.customProgramCacheKey = () => finish
  material.onBeforeCompile = shader => {
    shader.vertexShader = `varying vec2 facadePoint;\n${shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
        facadePoint = position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));`,
    )}`
    shader.fragmentShader = `varying vec2 facadePoint;\n${shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 course = facadePoint * vec2(${finish === 'lattice' ? '3.7, 4.2' : '5.1, 11.6'});
      course.x += 0.5 * mod(floor(course.y), 2.0);
      vec2 brick = abs(fract(course) - 0.5);
      float detail = 1.0 - smoothstep(0.20, 0.58, length(fwidth(course)));
      float joint = smoothstep(0.42, 0.49, max(brick.x, brick.y)) * detail;
      vec3 mortar = diffuseColor.rgb * 0.7 + vec3(0.065);
      diffuseColor.rgb = mix(diffuseColor.rgb, mortar, joint * 0.55);
      ${finish === 'lattice' ? `
        float recess = (1.0 - smoothstep(0.22, 0.29, max(brick.x, brick.y * 1.3))) * detail;
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.9, vec3(0.038, 0.022, 0.017), recess * 0.92);
      ` : ''}
    `)}`
  }
  return material
}

export function createCorridorFrontage(name: string, fronts: Frontage[], tiles: CorridorBlocks, ground: Elevation, footprints?: Footprint[]) {
  const placements: Record<Finish, Detail[]> = { plain: [], brick: [], lattice: [] }
  const stone = new THREE.Color(0xb9ae9c)
  const roofGroups = new Map<string | number, number[]>()
  const defaultRoofColor = fronts.some(front => front.details) ? 0x9f7356 : 0xb15b3e
  const pediments: number[] = []
  const glass = [0x506365, 0x63777a, 0x44585c, 0x9b8b73].map(c => new THREE.Color(c))
  const shutter = new THREE.Color(0x405e56)
  const terracotta = new THREE.Color(0xa65238)
  const shopGlass = new THREE.Color(0x415457)
  const iron = new THREE.Color(0x484742)
  const timber = new THREE.Color(0x674f3e)
  const awning = [0x78866b, 0xd3c5a6].map(tint => new THREE.Color(tint))
  const transform = new THREE.Object3D()

  for (const style of fronts) {
    const building = tiles[style.tile]?.buildings.find(candidate => candidate.id === style.id)
    if (!building) continue
    const hero = style.id === '6030004VK2762N'
    const streetDetails = style.details
    const color = new THREE.Color(hero ? '#be7857' : style.color)
    const trim = new THREE.Color(style.trim)
    const roofColor = style.roofColor ?? defaultRoofColor
    const eave = style.roofColor ? new THREE.Color(style.roofColor) : terracotta
    const roofs = roofGroups.get(roofColor) ?? []
    roofGroups.set(roofColor, roofs)
    const lowerWall = color.clone().lerp(stone, .32)
    for (const part of building.parts) {
      const ring = part.rings[0]
      if (!ring || ring.length < 3 || part.floors < 1) continue
      const samples = ring.map(point => ground(...point)).sort((a, b) => a - b)
      const base = samples[Math.floor(samples.length / 2)]
      const top = base + part.floors * 3.08 + .32
      const plinthTop = Math.min(top - .25, base + (style.style === 'library' ? 1.68 : style.style === 'shopfront' ? 2.46 : streetDetails && style.style === 'stone' ? 2.87 : .34))
      footprints?.push({ building: style.id, ring, bottom: samples[0] - 1, top, front: .115, plinth: { top: plinthTop, front: .16 }, color: `#${color.getHexString()}` })
      const rim = ring.map(([x, z]) => [x, top, z])
      if (hero) {
        // Hip ends meet the ridge one half-span in from each short face.
        const ridge = (a: number, b: number, c: number, d: number) => [
          .445 * (ring[a][0] + ring[b][0]) + .055 * (ring[c][0] + ring[d][0]),
          top + 2.45,
          .445 * (ring[a][1] + ring[b][1]) + .055 * (ring[c][1] + ring[d][1]),
        ]
        const l = ridge(0, 1, 2, 3)
        const r = ridge(2, 3, 0, 1)
        const [a, b, c, d] = rim
        roofs.push(...a, ...l, ...b, ...b, ...l, ...c, ...c, ...l, ...r,
          ...c, ...r, ...d, ...d, ...r, ...a, ...a, ...r, ...l)
      } else if (part.roof) {
        for (const triangle of part.roof) {
          for (const [x, z, height] of triangle) roofs.push(x, top + height, z)
        }
      } else {
        const outline = ring.map(p => new THREE.Vector2(...p))
        const holes = streetDetails ? part.rings.slice(1) : []
        const roofVertices = rim.concat(holes.flat().map(([x, z]) => [x, top, z]))
        for (const face of THREE.ShapeUtils.triangulateShape(outline, holes.map(hole => hole.map(p => new THREE.Vector2(...p))))) {
          for (const i of face.reverse()) roofs.push(...roofVertices[i])
        }
      }
      const walls = (streetDetails ? part.rings : [ring]).flatMap((boundary, i) => boundary.map((a, index) => ({
        a, b: boundary[(index + 1) % boundary.length], index, boundary, inner: i > 0,
      })))
      for (const { a, b, index, boundary, inner } of walls) {
        const { length, direction, out } = outerNormal(a, b, boundary)
        if (inner) { out[0] *= -1; out[1] *= -1 }
        if (length < .01) continue
        const pointAt = (across: number, front = 0): Point => [
          a[0] + direction[0] * across + out[0] * front,
          a[1] + direction[1] * across + out[1] * front,
        ]

        const box = (across: number, y: number, front: number, width: number, height: number, depth: number, tint: THREE.Color, finish: Finish = 'plain', tilt = 0) => {
          const [x, z] = pointAt(across, front)
          transform.position.set(x, y, z)
          transform.rotation.set(0, Math.atan2(-direction[1], direction[0]), 0)
          if (tilt) transform.rotateX(tilt)
          transform.scale.set(width, height, depth)
          transform.updateMatrix()
          placements[finish].push({ matrix: transform.matrix.clone(), color: tint })
        }

        const span = length + .015
        const wallFoot = samples[0] - 1
        const library = style.style === 'library'
        const shopfront = style.style === 'shopfront'
        const lowerFace = streetDetails && style.style === 'stone'
        const plinth = plinthTop
        box(length / 2, (wallFoot + plinth) / 2, .08, span, plinth - wallFoot, .16, lowerFace ? lowerWall : stone)
        const finish: Finish = library ? 'lattice' : style.style === 'stone' || streetDetails === 'convent' ? 'plain' : 'brick'
        box(length / 2, (plinth + top) / 2, .055, span, top - plinth, .12, color, finish)
        box(length / 2, top - .095, .14, span, .19, library ? .24 : .28, trim)
        if (streetDetails) {
          box(length / 2, top + .045, .12, span + .14, .12, .32, eave)
          if (length > 4.5) box(length / 2, base + 3.08, .135, span, .095, .19, trim)
          if (inner) continue
        }
        if (style.style === 'church' && length < 2.25 && length > 1.2) {
          box(length / 2, base + 3.62, .14, .59, 2.98, .13, trim)
          box(length / 2, base + 3.62, .22, .39, 2.74, .05, shopGlass)
        }
        if (length < 2.25) continue
        if (style.style === 'stone' || shopfront || library) {
          box(length / 2, plinth, .17, span, .19, .23, trim)
          for (const end of [.2, length - .2]) box(end, (plinth + top) / 2, .14, .32, top - plinth, .12, trim)
        }
        if (hero) {
          if (index === 1) {
            box(length / 2, top + 2.45, -7.7, length * .78, .15, .26, terracotta)
            for (const fraction of [.19, .45, .74]) {
              box(length * fraction, top + 2.07, -5.2, .92, 1.85, .72, trim)
              box(length * fraction, top + 2.95, -5.2, 1.13, .16, .89, terracotta)
            }
          }
          box(length / 2, top + .045, .12, span + .45, .11, .38, terracotta)
          for (const end of [.23, length - .23]) box(end, (plinth + top) / 2, .133, .32, top - plinth, .09, trim)
          for (const level of [1, 2]) box(length / 2, base + level * 3.08, .13, span, .105, .13, trim)
        }
        if (library && length < 3) continue

        const civic = streetDetails === 'public-building'
        const convent = streetDetails === 'convent'
        const tallGlass = streetDetails === 'glazed-bays'
        const masonryBalcony = streetDetails === 'solid-balconies'
        const hasPortal = part.portalEdge === index
        const bays = Math.max(1, Math.round(length / (convent ? 5.2 : shopfront || civic ? 3.9 : 3.25)))
        const storeys = Math.min(part.floors, Math.max(1, Math.floor((top - base) / 2.05)))
        const levelHeight = (top - base) / storeys
        if (hasPortal) {
          const middle = length / 2
          const width = Math.min(7.85, length * .56)
          const front = .26
          const rise = 2.29
          const left = pointAt(middle - width / 2, front)
          const right = pointAt(middle + width / 2, front)
          const peak = pointAt(middle, front)
          pediments.push(left[0], top, left[1], right[0], top, right[1], peak[0], top + rise, peak[1])
          const doorstep = ground(...peak) + .08
          const columns = top - doorstep
          for (const side of [-1, 1]) box(middle + side * width * .45, doorstep + columns / 2, .22, .42, columns, .25, trim)
          box(middle, top + .045, .28, width, .15, .41, trim)
          box(middle, doorstep + 1.38, .20, 1.65, 2.76, .23, timber)
          box(middle, doorstep + 2.82, .27, 2.24, .20, .41, trim)
          box(middle, doorstep, .39, 2.56, .13, .80, stone)
          box(middle, doorstep + 4.48, .19, .62, 1.34, .16, shopGlass)
          box(middle, top + rise + .32, .25, .085, .72, .12, trim)
          box(middle, top + rise + .42, .25, .4, .075, .12, trim)
        }
        for (let bay = 0; bay < bays; bay++) {
          const across = (bay + .5) * length / bays
          if (hasPortal && Math.abs(across - length / 2) < 3.7) continue
          const threshold = ground(...pointAt(across)) + .07
          const entrance = bay === Math.floor((bays - 1) / 2) || hero && bays > 9 && bay % 7 === 3
          for (let floor = 0; floor < storeys; floor++) {
            const door = entrance && floor === 0 && length > 4
            const shopWindow = shopfront && floor === 0 && !door
            const width = Math.min(length / bays * (shopWindow ? .8 : .7), shopWindow ? 3.85 : door ? 1.28 : civic ? 2.35 : convent ? 1.02 : 1.75)
            const height = door ? 2.04 : shopWindow ? 1.78 : tallGlass ? 2.02 : civic ? .78 : Math.min(1.37, levelHeight * .61)
            const y = door ? threshold + height / 2 : shopWindow ? threshold + 1.18 : base + (floor + .57) * levelHeight
            if (y - height / 2 < threshold - .001 || y + height / 2 > top - .12) continue
            const frame = shopWindow ? iron : trim
            box(across, y, .115, width + .115, height + .12, .085, frame)
            box(across, y, .166, width, height, .025, door ? timber : shopWindow ? shopGlass : glass[(bay * 5 + floor + index) % (hero ? 4 : 3)])
            if (door) {
              if (hero) {
                box(across, y + 1.15, .55, 2.24, .16, 1.12, shutter)
                box(across, y + .42, .19, width * .74, .66, .05, shopGlass)
                box(across, threshold, .42, 1.96, .14, .92, stone)
              }
              if (streetDetails) {
                box(across, y + 1.09, .29, 1.63, .13, .52, trim)
                box(across, threshold, .27, 1.66, .15, .55, stone)
                box(across, y + .45, .186, width * .62, .43, .037, shopGlass)
              }
              box(across + width * .32, y - .06, .193, .045, .15, .045, iron)
              continue
            }
            box(across, y, .189, .035, height, .031, frame)
            if (hero && floor === 1 && bay % 3 !== 1) {
              box(across, y - .64, .31, 1.18, .19, .31, terracotta)
              box(across, y - .485, .32, 1.24, .16, .32, new THREE.Color(0x697f40))
              for (const x of [-.47, -.25, .04, .41]) {
                box(across + x, y - .37, .39, .13, .12, .14, new THREE.Color(bay % 2 ? 0xf2ba88 : 0xe87860))
              }
            }
            if (hero) {
              box(across, y + .28, .19, width, .044, .036, trim)
              if (bay % 3 !== 1) {
                for (const sign of [-1, 1]) box(across + sign * (width / 2 + .21), y, .185, .3, height + .09, .09, shutter)
              }
            }
            if (tallGlass) {
              for (const bar of [-.47, 0, .47]) box(across, y + bar, .188, width, .037, .033, trim)
              for (const bar of [-.31, .31]) box(across + width * bar, y, .188, .028, height, .032, trim)
            }
            if (shopWindow || library || style.style === 'stone') box(across, y - .21, .19, width, .038, .034, frame)
            const sill = y - height / 2 - .07
            const balcony = streetDetails === 'balconies' || masonryBalcony ? (bay + index) % 3 === 1 : hero ? bay % 3 === 1 : (bay + index) % 4 === 1
            if (floor && (style.style === 'residential' || streetDetails === 'balconies' || masonryBalcony) && bays > 1 && balcony) {
              box(across, sill, .28, width + .33, .115, .44, trim)
              if (masonryBalcony) box(across, sill + .29, .47, width + .28, .53, .13, color)
              else {
                box(across, sill + .6, .49, width + .32, .045, .05, iron)
                for (let baluster = -2; baluster <= 2; baluster++) box(across + baluster * (width + .32) / 4, sill + .32, .49, .028, .52, .035, iron)
              }
              if (streetDetails === 'balconies' && bay % 2 !== index % 2) {
                for (let stripe = -3; stripe <= 3; stripe++) {
                  box(across + stripe * width / 7, y + .62, .43, width / 7 + .008, .041, .60,
                    awning[Math.abs(stripe) % 2], 'plain', .38)
                }
              }
            } else box(across, sill, .18, width + .22, .07, .19, trim)
          }
        }
      }
    }
  }

  const group = new THREE.Group()
  group.name = name
  for (const finish of Object.keys(placements) as Finish[]) {
    const details = placements[finish]
    if (!details.length) continue
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), facadeMaterial(finish), details.length)
    for (const [index, { matrix, color }] of details.entries()) {
      mesh.setMatrixAt(index, matrix)
      mesh.setColorAt(index, color)
    }
    mesh.castShadow = finish === 'plain'
    mesh.receiveShadow = true
    group.add(mesh)
  }
  for (const [color, roofs] of roofGroups) {
    if (!roofs.length) continue
    const roof = new THREE.BufferGeometry()
    roof.setAttribute('position', new THREE.Float32BufferAttribute(roofs, 3))
    roof.computeVertexNormals()
    const mesh = new THREE.Mesh(roof, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }))
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  if (pediments.length) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pediments, 3))
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: 0xd0c0a8, side: THREE.DoubleSide }))
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}
