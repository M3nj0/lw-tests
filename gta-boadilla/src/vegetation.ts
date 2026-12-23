import * as THREE from 'three'
import { colorTexture } from './environment.ts'
import { Island, tileCorner, type Detail } from './map.ts'

function generator(seed: number) {
  return () => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    return (seed >>> 0) / 4294967296
  }
}

const crownColors = [0xc1db79, 0x7db985, 0x539479, 0xffb451].map(hex => new THREE.Color(hex))

// One repeating patch in metres, shared by every grassy surface.
export const meadowSpan = 32
export function paintMeadow(ctx: CanvasRenderingContext2D) {
  const random = generator(28660)
  function mark(x: number, z: number, radius: number, width: number, angle: number, color: string) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x, z, radius, width, angle, 0, Math.PI*2)
    ctx.fill()
  }
  for (let i=0; i<860; i++) {
    const x = .4 + random()*(meadowSpan-.8), z = .4 + random()*(meadowSpan-.8)
    const size = .07 + random()*.1, a = random()*Math.PI*2
    const tint = random() < .6 ? '#48824975' : '#cce87570'
    const blades = random() < .5 ? 2 : 3
    for (let j=0; j<blades; j++) {
      const angle = a + j*.78, r = size * (.55 + random()*.65)
      mark(x + Math.cos(angle)*r, z + Math.sin(angle)*r, r, r*.31, angle, tint)
    }
  }
  for (let i=0; i<24; i++) {
    const x = 1+random()*(meadowSpan-2), z = 1+random()*(meadowSpan-2)
    const petals = ['#fff8dd', '#ffdb69', '#fff8dd', '#ffaf8a'][i%4]
    for (let j=0; j<3; j++) {
      const u = x + random()*1.4-.7, v = z + random()*1.4-.7, r = .065 + random()*.045
      mark(u, v, r*1.95, r, random()*Math.PI, '#518542')
      for (let k=0; k<5; k++) {
        const a = k*Math.PI*.4
        mark(u+Math.cos(a)*r*.77, v+Math.sin(a)*r*.77, r*.73, r*.49, a, petals)
      }
      mark(u,v,r*.52,r*.52,0,'#f39835')
    }
  }
}

// Each species shares the same shading and tint between its side and overhead views.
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
    const clusters: { x:number, y:number, r:number }[] = []
    for (let i = 0; i < 54; i++) {
      const t = Math.PI * random() * 2, d = Math.sqrt(random())
      const y = top ? .5 + Math.cos(t) * d * .34 : base + Math.cos(t) * d * (pine ? .16 : cypress ? .34 : .258)
      const width = cypress && !top ? .05 + .3 * y : .34
      const x = .5 + Math.sin(t) * d * width
      const r = .085 + random() * .064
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
      const light = 49 + (1 - y) * 34 + random() * 10 + (top ? 6 : 0)
      const shade = ctx.createLinearGradient(x - r*.4, y - r, x + r*.4, y + r)
      shade.addColorStop(0, `hsl(47 95% ${light + 8}%)`)
      shade.addColorStop(.35, `hsl(48 25% ${light}%)`)
      shade.addColorStop(1, `hsl(212 22% ${light - 25}%)`)
      ctx.fillStyle = shade
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = `hsl(48 94% ${light + 12}% / .65)`
      for (let leaf = 0; leaf < 6; leaf++) {
        const t = random() * Math.PI, d = (.45 + .44 * random()) * r
        ctx.beginPath()
        ctx.ellipse(x + Math.cos(t)*d, y - Math.sin(t)*d, r*.15, r*.07, t, 0, Math.PI * 2)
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
    const tint = crownColors[species]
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
        color.push(tint.r * shade, tint.g * shade, tint.b * shade)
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
