import * as THREE from 'three'
import { colorTexture } from './environment.ts'
import { Island, tileCorner, type Detail } from './map.ts'

function generator(seed: number) {
  return () => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    return (seed >>> 0) / 4294967296
  }
}

// Each row contains a side view and a crown viewed from above, with the same palette.
function canopyAtlas() {
  const size = 384
  const canvas = document.createElement('canvas')
  canvas.width = size * 2
  canvas.height = size * 4
  const ctx = canvas.getContext('2d')!
  const random = generator(28660)
  for (let species = 0; species < 4; species++) for (let top = 0; top <= 1; top++) {
    ctx.setTransform(size, 0, 0, size, size * top, species * size)
    const pine = species === 1, cypress = species === 2
    const base = pine ? .32 : cypress ? .47 : .395
    const hue = [82, 91, 108, 70][species]
    const clusters: { x:number, y:number, r:number }[] = []
    for (let i = 0; i < 116; i++) {
      const t = Math.PI * random() * 2, d = Math.sqrt(random())
      const y = top ? .5 + Math.cos(t) * d * .38 : base + Math.cos(t) * d * (pine ? .2 : cypress ? .39 : .302)
      const width = cypress && !top ? .09 + .34 * y : .385
      const x = .5 + Math.sin(t) * d * width
      const r = .044 + random() * .058
      clusters.push({ x, y, r })
    }
    if (!top) {
      ctx.lineCap = 'round'
      for (let i = 0; i < 10; i++) {
        const {x, y} = clusters[i]
        ctx.lineWidth = .011
        ctx.strokeStyle = '#584334'
        ctx.beginPath()
        ctx.moveTo(.5, pine ? .7 : .79)
        ctx.lineTo(.5 + (x - .5) * .66, y + .14)
        ctx.lineTo(x, y)
        ctx.stroke()
      }
      const bark = ctx.createLinearGradient(.48, 0, .52, 0)
      bark.addColorStop(0, '#30271c')
      bark.addColorStop(.8, '#795e40')
      bark.addColorStop(1, '#514433')
      ctx.fillStyle = bark
      ctx.beginPath()
      ctx.moveTo(.47, 1)
      ctx.lineTo(.492, .38)
      ctx.lineTo(.505, .38)
      ctx.lineTo(.525, 1)
      ctx.fill()
    }
    for (const {x, y, r} of clusters.sort((a,b) => b.y - a.y)) {
      const brightness = random() * 10 + (1 - y) * 17 + (top ? 6 : 0)
      for (let leaf = 0; leaf < 105; leaf++) {
        const t = random() * 6.28, d = Math.sqrt(random()) * r
        const dx = Math.cos(t) * d, dy = Math.sin(t) * d
        const light = brightness + random() * 12 - (dy/r) * 8 + 5
        ctx.fillStyle = `hsl(${Math.round(hue + random()*12)} ${Math.round(24+random()*24)}% ${Math.round(light)}%)`
        ctx.beginPath()
        ctx.ellipse(x + dx, y + dy, .008 + random() * .013, .006 + random() * .008, t, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  return colorTexture(canvas)
}

let foliage: THREE.MeshBasicMaterial
export function prepareTrees() {
  foliage ??= new THREE.MeshBasicMaterial({
    map: canopyAtlas(), alphaTest: .39, vertexColors: true, side: THREE.DoubleSide,
  })
  // Fade the horizontal crown at street level, where it would appear as a line.
  foliage.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float canopyPitch;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ncanopyPitch = uv.x > .5 ? abs(normalize(cameraPosition-position).y) : 1.;',
    )
    shader.fragmentShader = 'varying float canopyPitch;\n' + shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      'diffuseColor.a *= smoothstep(.16,.55,canopyPitch);\n#include <alphatest_fragment>',
    )
  }
}

export function woodland(field: Island, key: string, heights: Int16Array, detail: Detail) {
  const [x0, z0] = tileCorner(key)
  const random = generator((x0 * 101 + z0 * 59 + 236) | 0)
  const position: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = []
  for (let i = 0; i < heights.length; i += 3) {
    const x = x0 + heights[i] / 10, z = z0 + heights[i + 1] / 10
    const h = Math.min(heights[i + 2] / 10, 25)
    const y = field.ground(x,z) - .18
    const r = random()
    const species = r < .44 ? 0 : r < .75 ? 1 : r < .81 && h > 6 ? 2 : 3
    const radius = Math.min(6.6, h * (species === 2 ? .18 : .35 + random() * .26))
    const angle = random() * Math.PI
    const tone = .65 + random() * .53
    if (detail === 'far' && h < 5) continue
    const quad = (top: boolean, a: number) => {
      const first = position.length / 3
      const dx = Math.cos(a) * radius, dz = Math.sin(a) * radius
      const b = y + h * (species === 1 ? .73 : .64)
      if (top) {
        position.push(x-dx-dz,b,z-dz+dx, x+dx-dz,b,z+dz+dx, x+dx+dz,b,z+dz-dx, x-dx+dz,b,z-dz-dx)
      } else {
        position.push(x-dx,y,z-dz, x+dx,y,z+dz, x+dx,y+h,z+dz, x-dx,y+h,z-dz)
      }
      const u = top ? .5 : 0, v = .75 - species * .25
      uv.push(u+.002,v+.001, u+.498,v+.001, u+.498,v+.249, u+.002,v+.249)
      for (let k = 0; k < 4; k++) {
        const shade = tone * (top ? 1 : k < 2 ? .54 : 1.15)
        color.push(shade,shade,shade)
      }
      index.push(first, first+1, first+2, first, first+2, first+3)
    }
    const planes = detail === 'close' ? 3 : 2
    for (let p = 0; p < planes; p++) quad(false, angle + Math.PI * p / planes)
    if (detail !== 'far') quad(true,angle)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position,3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color,3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  const trees = new THREE.Mesh(geo, foliage)
  trees.castShadow = detail === 'close'
  return trees
}
