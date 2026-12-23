import * as THREE from 'three'
import type { Building } from './buildings.ts'
import { gardenPoint, isParterre, plots } from './gardens.ts'
import { clippedEnds, Island, segmentDistance, TILE, tileCorner, type Geography, type Point } from './map.ts'

const solid = new THREE.MeshLambertMaterial()
const shapes = {
  box: () => new THREE.BoxGeometry(),
  post: () => new THREE.CylinderGeometry(.42,.5,1,10),
  pool: () => new THREE.CylinderGeometry(.5,.5,1,48),
  dome: () => new THREE.ConeGeometry(.5,1,12),
  stone: () => new THREE.DodecahedronGeometry(.5,0),
}
type Shape = keyof typeof shapes

class Objects {
  private layers = new Map<Shape, {matrix: THREE.Matrix4, tint: number}[]>()

  add(shape: Shape, tint: number, x: number, y: number, z: number,
    width: number, height: number, depth: number, heading = 0, slope = 0) {
    const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0,heading,slope,'YXZ'))
    matrix.scale(new THREE.Vector3(width,height,depth)).setPosition(x,y,z)
    if (!this.layers.has(shape)) this.layers.set(shape,[])
    this.layers.get(shape)!.push({ matrix, tint })
  }

  line(a: Point, b: Point, field: Island, tint: number, width: number, bottom: number, top: number) {
    const dx = b[0] - a[0], dz = b[1] - a[1]
    const len = Math.hypot(dx,dz)
    if (len < .01) return
    const n = Math.ceil(len / 3)
    const heading = Math.atan2(-dz,dx)
    for (let i=0; i<n; i++) {
      const t = (i+.5)/n, x = a[0] + dx*t, z = a[1] + dz*t
      const dy = field.ground(x+dx/(2*n),z+dz/(2*n)) - field.ground(x-dx/(2*n),z-dz/(2*n))
      this.add('box',tint,x,field.ground(x,z)+(top+bottom)/2,z,
        Math.hypot(len/n,dy)+.06,top-bottom,width,heading,Math.atan2(dy,len/n))
    }
  }

  build() {
    const group = new THREE.Group()
    for (const [type, instances] of this.layers) {
      const mesh = new THREE.InstancedMesh(shapes[type](),solid,instances.length)
      for (const [i, {matrix,tint}] of instances.entries()) {
        mesh.setMatrixAt(i,matrix)
        mesh.setColorAt(i,new THREE.Color(tint))
      }
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  }
}

function lowerGarden(field: Island, objects: Objects) {
  function border(u: number, v: number, width: number, depth: number, height: number) {
    const corners = [gardenPoint(u,v), gardenPoint(u+width,v),
      gardenPoint(u+width,v+depth), gardenPoint(u,v+depth)]
    for (let i=0; i<4; i++) {
      objects.line(corners[i], corners[(i+1)%4], field, 0x50813b, .65, -.1, height)
    }
  }
  function shrub(u: number, v: number, tint: number, size: number) {
    const [x,z] = gardenPoint(u,v)
    objects.add('stone', tint, x, field.ground(x,z) + size*.32, z, size, size*.84, size)
  }
  for (const {left, top, width, height, pattern} of plots) {
    border(left, top, width, height, .62)
    for (const i of [0,1]) for (const j of [0,1]) {
      const u = left + i*width/2, v = top + j*height/2
      shrub(left+i*width, top+j*height, 0x467c32, 1.65)
      if (pattern === 'knot') {
        border(u+1.4, v+1.4, width/2-2.8, height/2-2.8, .54)
        border(u+3.4, v+3.4, width/2-6.8, height/2-6.8, .44)
      }
      if (pattern === 'orchard' || pattern === 'rows') {
        for (let a=0; a<4; a++) for (let b=0; b<3; b++) {
          const tint = pattern === 'orchard' ? 0x52873e : [0xda7855,0xe9a344,0xb88cc3][b]
          shrub(u+2+a*2.7, v+2.4+b*2.8, tint, pattern === 'orchard' ? 1.8 : 1.15)
        }
      }
    }
  }
}

function palaceGarden(field: Island, objects: Objects, data: Geography) {
  lowerGarden(field, objects)
  // The mapped parterres give both sides of the garden their distinct outlines.
  for (const area of data.areas) {
    if (!isParterre(area)) continue
    const color = [0x385d25,0x4d702e,0x406725][area.p.length % 3]
    for (let i=0; i<area.p.length; i++) {
      objects.line(area.p[i],area.p[(i+1) % area.p.length],field,color,.38,-.1,.56)
    }
  }
  const enclosure: [Point,Point][] = [
    [[799.8,-242],[836.3,-198.5]], [[836.3,-198.5],[876.5,-234.6]],
    [[882.5,-240.6],[918,-272]], [[918,-272],[879,-315]],
    [[800,-135],[889,-217]], [[896,-222],[992,-310]],
    [[992,-310],[1086,-209]], [[1086,-209],[881,-25]], [[881,-25],[800,-116]],
  ]
  for (const [a,b] of enclosure) {
    objects.line(a,b,field,0xb08a6b,.56,-.48,1.02)
    objects.line(a,b,field,0xd7c3a2,.78,.96,1.18)
  }
  const cx = 860.57, cz = -253.48, y = field.ground(cx,cz)
  objects.add('pool',0xc6b495,cx,y+.13,cz,11.44,.63,11.44)
  objects.add('pool',0x379b9d,cx,y+.45,cz,10.45,.05,10.45)
  objects.add('post',0xd6c5a4,cx,y+1,cz,.52,1.2,.52)
  objects.add('pool',0xb7ae9e,cx,y+1.6,cz,2.1,.18,2.1)
  objects.add('post',0xebe0c7,cx,y+1.94,cz,.22,.52,.22)
}

function streetLights(field: Island, objects: Objects, data: Geography) {
  for (const road of data.roads) {
    if (!road.n || !['residential','primary','secondary','tertiary','living_street'].includes(road.t)) continue
    let gap = 17
    for (let k=1; k<road.p.length; k++) {
      const [ax,az] = road.p[k-1], [bx,bz] = road.p[k]
      const length = Math.hypot(bx-ax,bz-az)
      if (!length) continue
      const dx = (bx-ax)/length, dz = (bz-az)/length
      for (; gap<length; gap+=33) {
        const offset = road.w / 2 + .75
        const x = ax+gap*dx+dz*offset, z = az+gap*dz-dx*offset
        const y = field.ground(x,z), h = road.w > 7 ? 8.4 : 5.4
        objects.add('post',0x40474a,x,y+h*.49,z,.13,h*1.04,.13)
        objects.add('post',0x31383a,x,y+.31,z,.24,.68,.24)
        objects.add('box',0x343d3a,x-.33*dz,y+h,z+.33*dx,.9,.16,.28,Math.atan2(dx,dz))
        objects.add('box',0xffeed3,x-.47*dz,y+h-.09,z+.47*dx,.5,.055,.24,Math.atan2(dx,dz))
      }
      gap -= length
    }
  }
}

function transport(field: Island, objects: Objects, data: Geography) {
  for (const rail of data.rails ?? []) {
    for (let i=1; i<rail.length; i++) {
      const [x,z] = rail[i-1], [xx,zz] = rail[i]
      const len = Math.hypot(xx-x,zz-z)
      if (!len) continue
      for (const sign of [-1,1]) {
        const u = (zz-z)/len*.718*sign, v = (x-xx)/len*.718*sign
        objects.line([x+u,z+v],[xx+u,zz+v],field,0x67696a,.105,-.055,.12)
      }
    }
  }
  for (const road of data.roads) {
    if (!road.n || !['residential','tertiary','secondary'].includes(road.t)) continue
    for (let i=1; i<road.p.length; i++) {
      const [x,z] = road.p[i-1], [xx,zz] = road.p[i]
      const len = Math.hypot(xx-x,zz-z)
      const start = i === 1 ? 3.4 : 0
      const end = i === road.p.length-1 ? 3.4 : 0
      if (len <= start+end+.3) continue
      const dx = (xx-x)/len, dz = (zz-z)/len
      for (const sign of [-1,1]) {
        const u = dz * sign * (road.w/2+.11), v = -dx * sign * (road.w/2+.11)
        objects.line([x+u+dx*start,z+v+dz*start],[xx+u-dx*end,zz+v-dz*end],field,0xbfb9aa,.24,-.11,.145)
      }
    }
  }
}

// Clipped road tips get a jersey barrier so the cut reads as a closed municipal limit.
function termini(field: Island, objects: Objects, key: string, data: Geography) {
  const [x0, z0] = tileCorner(key)
  for (const end of clippedEnds(data.roads, field.ring)) {
    if (end.x < x0 || end.x >= x0 + TILE || end.z < z0 || end.z >= z0 + TILE) continue
    const dx = Math.cos(end.angle), dz = Math.sin(end.angle)
    const cx = end.x + dx * (end.w / 2 + 1.15), cz = end.z + dz * (end.w / 2 + 1.15)
    const half = end.w / 2 + .8
    objects.line([cx - dz * half, cz + dx * half], [cx + dz * half, cz - dx * half], field, 0xbfb9aa, .3, -.12, .74)
  }
}

function randomForTile(x: number, z: number) {
  let n = 27 + x * 1021 + z * 7129
  return () => {
    n = Math.imul(n,1664525) + 1013904223 | 0
    return (n >>> 0) / 4294967296
  }
}

export function coastTrees(field: Island, key: string) {
  const [x0,z0] = tileCorner(key)
  const r = randomForTile(x0,z0)
  const plants: number[] = []
  if (field.beach(x0+200,z0+200) > 540) return new Int16Array()
  for (let i=0; i<1650; i++) {
    const u = r() * TILE, v = r() * TILE
    const x = x0+u, z = z0+v, d = field.beach(x,z)
    if (d < 55 || d > 248) continue
    const density = Math.cos(x/27+z/19)*.35 + Math.sin(x/46-z/75)*.26 + .42
    if (r() > density || (d < 89 && r() > .33)) continue
    const h = (d < 89 ? .8 : 2) + (d < 89 ? 1.7 : 6) * r()
    plants.push(Math.round(u*10),Math.round(v*10),Math.round(h*10))
  }
  return Int16Array.from(plants)
}

function coast(field: Island, objects: Objects, x0: number, z0: number) {
  const random = randomForTile(x0,z0)
  for (let i=0; i<950; i++) {
    const x = x0+random()*TILE, z = z0+random()*TILE
    const d = field.beach(x,z)
    if (d < 41 || d > 182 || Math.sin(x/31+z/22) < -.25) continue
    const size = (.3+random()**3*5) * Math.min(1,d/80)
    objects.add('stone',random() < .5 ? 0x9f9079 : 0x8c816b,x,field.ground(x,z),z,
      1.8*size,size*1.25,1.4*size,random()*6,random()*.8)
  }
  if (x0 !== 1200 || z0 !== 2800) return
  // Small groups of sunshades follow the local curvature of the invented southern beach.
  for (let x=1202; x<1470; x+=9) {
    if (random() < .27) continue
    for (let line=0; line<2; line++) {
      let z = 3200
      const target = 16 + 12 * line + random() * 3
      while (field.beach(x,z)<target && z>2800) z--
      const y = field.ground(x,z)
      const fabric = [0xf8e2c6,0xc65839,0x458ca7,0xf1ad47][Math.floor(random()*4)]
      objects.add('post',0xc1aa87,x,y+1.18,z,.09,2.52,.09)
      objects.add('dome',fabric,x,y+2.42,z,3.8,.78,3.8)
      objects.add('post',0xeee7d7,x,y+2.035,z,3.82,.095,3.82)
      for (const sign of [-1,1]) {
        const sx = x+sign*1.13, sy = field.ground(sx,z+1.1)
        objects.add('box',0x876b4d,sx,sy+.14,z+1.1,.74,.28,1.9)
        objects.add('box',0xe8e5cf,sx,sy+.32,z+1.1,.74,.12,1.9)
        objects.add('box',fabric,sx,sy+.52,z+.44,.74,.36,.54)
      }
    }
  }
}

function gardens(field: Island, objects: Objects, data: Geography, buildings: Building[]) {
  const roads = data.roads.filter(r => r.w >= 3 && !['motorway','track','footway'].includes(r.t))
  for (const {garden: ring, id} of buildings) {
    if (!ring?.length) continue
    const style = id.charCodeAt(5) % 4
    const stone = [0xb69b87,0x9c6d57,0xd7cfba,0xb7ac9f][style]
    const hedge = [0x495931,0x374728,0x35442d,0x55623c][style]
    const wall = (a: Point, b: Point) => {
      objects.line(a,b,field,stone,.27,-.23,.8)
      objects.line(a,b,field,hedge,.46,.78,1.52+style*.13)
    }
    // Leave an opening on the side most likely to face a street.
    let gate = -1, distance = Infinity
    for (let i=0; i<ring.length; i++) {
      const [x,z] = ring[i], [xx,zz] = ring[(i+1)%ring.length]
      if (Math.hypot(xx-x,zz-z) < 6) continue
      for (const road of roads) for (let j=1; j<road.p.length; j++) {
        const d = segmentDistance((x+xx)/2,(z+zz)/2,road.p[j-1],road.p[j])
        if (d < distance) {
          distance = d
          gate = i
        }
      }
    }
    for (let i=0; i<ring.length; i++) {
      const a = ring[i], b = ring[(i+1)%ring.length]
      if (i !== gate) {
        wall(a,b)
        continue
      }
      const dx = b[0]-a[0], dz = b[1]-a[1], fraction = 2/Math.hypot(dx,dz)
      for (const sign of [-1,1]) {
        const x = a[0]+dx*(.5+fraction*sign), z = a[1]+dz*(.5+fraction*sign)
        wall(sign === -1 ? a : b,[x,z])
        objects.add('box',stone,x,field.ground(x,z)+.92,z,.47,2,.47,Math.atan2(-dz,dx))
      }
    }
  }
}

export function details(field: Island, key: string, data: Geography, buildings: Building[] = []) {
  const objects = new Objects()
  const [x,z] = tileCorner(key)
  if (key === '2_-1') palaceGarden(field,objects,data)
  if (field.beach(x+200,z+200) < 510) coast(field,objects,x,z)
  gardens(field,objects,data,buildings)
  transport(field,objects,data)
  streetLights(field,objects,data)
  termini(field,objects,key,data)
  return objects.build()
}
