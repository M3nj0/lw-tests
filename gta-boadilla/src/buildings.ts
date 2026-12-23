import * as THREE from 'three';

export type BuildingPoint = [number, number];
export type BuildingPart = { floors: number; height?: number; rings: BuildingPoint[][] };
export type Building = {
  id: string;
  center: BuildingPoint;
  parts: BuildingPart[];
  kind?: 'palace' | 'industrial';
  garden?: Point[];
};

type Point = BuildingPoint;
type Vertex = [number, number, number];
type Ground = (x: number, z: number) => number;
type Plane = (point: Point) => number;
type Finish = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
type RoofPhoto = { texture: THREE.Texture; x: number; z: number };

type Face = {
  color: THREE.Color;
  finish?: Finish;
  coordinates?: (point: Vertex) => [number, number, number, number];
};

const plainMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92 });
const detailedMaterial = plainMaterial.clone();
detailedMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 buildingCoordinates;
      attribute float buildingFinish;
      varying vec4 vBuildingCoordinates;
      varying float vBuildingFinish;
      varying vec2 worldXZ;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vBuildingCoordinates = buildingCoordinates;
      worldXZ = position.xz;
      vBuildingFinish = buildingFinish;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec4 vBuildingCoordinates;
      varying float vBuildingFinish;
      varying vec2 worldXZ;

      #ifdef LOCAL_ROOF
        uniform sampler2D aerial;
        uniform vec2 tileCorner;
      #endif
      float cellVariation(vec2 id) {
        vec3 p = fract(vec3(id.xyx) * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float insideRectangle(vec2 p, vec2 extent, vec2 softness) {
        vec2 outline = 1.0 - smoothstep(extent - softness, extent + softness, abs(p));
        return outline.x * outline.y;
      }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 metres = vBuildingCoordinates.xy;
      vec2 grid = vBuildingCoordinates.zw;
      float mode = vBuildingFinish;
      vec2 metresAA = max(fwidth(metres), vec2(0.001));
      vec2 gridAA = max(fwidth(grid), vec2(0.001));
      if (mode > 4.5 && mode < 5.5) {
        vec2 tiles = metres * vec2(4.0, 3.0);
        vec2 local = fract(tiles);
        float grain = cellVariation(floor(tiles));
        float trough = 0.8 + 0.20 * sin(local.x * PI);
        float courses = smoothstep(0.035, 0.13, local.y);
        float fade = 1.0 - smoothstep(0.04, 0.42, max(metresAA.x, metresAA.y));
        diffuseColor.rgb *= mix(1.0, (0.86 + 0.24 * grain) * trough * (0.82 + 0.18 * courses), fade);
      } else if (mode > 8.5) {
        float repairs = cellVariation(floor(metres / 3.5));
        diffuseColor.rgb *= 0.96 + repairs * 0.08;
      } else if (mode > 7.5) {
        vec2 opening = grid - vec2(0.5, 0.52);
        float ellipse = length(opening * vec2(5.8, 2.5));
        float softness = max(fwidth(ellipse), 0.012);
        float openingFrame = 1.0 - smoothstep(0.92, 0.92 + softness, ellipse);
        float openingGlass = 1.0 - smoothstep(0.70, 0.70 + softness, ellipse);
        float mullion = smoothstep(0.015, 0.025 + gridAA.x, abs(opening.x));
        vec2 panel = vec2(abs(opening.x) - 0.29, opening.y);
        float panelFrame = insideRectangle(panel, vec2(0.087, 0.35), gridAA);
        float panelInset = insideRectangle(panel, vec2(0.068, 0.31), gridAA);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.47, 0.33, 0.24), panelFrame);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.15, 0.12), panelInset);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.53, 0.43, 0.35), openingFrame);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.48, 0.38, 0.31), vec3(0.027, 0.043, 0.047), mullion), openingGlass);
      } else if (mode > 0.5) {
        float risingLight = smoothstep(-0.2, 4.5, metres.y);
        diffuseColor.rgb *= mix(.69, 1., risingLight);
        diffuseColor.rgb *= .93 + .07*smoothstep(.15,.55,fract(grid.y+.11));
        bool brick = mode < 1.5 || (mode > 2.5 && mode < 3.5);
        if (brick) {
          vec2 row = metres * vec2(4.3, 13.0);
          row.x += mod(floor(row.y), 2.0) * 0.5;
          vec2 cell = fract(row) - 0.5;
          float mortar = 1.0 - insideRectangle(cell, vec2(0.46, 0.44), min(metresAA * vec2(4.3, 13.0), vec2(0.16)));
          float grains = 0.86 + 0.27 * cellVariation(floor(row));
          float fade = 1.0 - smoothstep(0.025, 0.20, max(metresAA.x, metresAA.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * grains, diffuseColor.rgb * 0.71 + vec3(0.09), mortar * 0.65), fade);
        } else {
          float grain = cellVariation(floor(metres * 18.0));
          float fade = 1.0 - smoothstep(0.03, 0.14, max(metresAA.x, metresAA.y));
          diffuseColor.rgb *= 1.0 - grain * 0.13 * fade;
        }
        if (mode < 2.5 || mode > 5.5) {
          bool palace = mode > 5.5 && mode < 6.5;
          bool warehouse = mode > 6.5;
          vec2 windowCell = fract(grid) - vec2(0.5, 0.51);
          vec2 extent = palace ? vec2(0.145, 0.33) : vec2(0.225, 0.265);
          if (warehouse) extent = vec2(0.37, 0.13);
          float available = 1.0 - smoothstep(0.25, 0.50, max(gridAA.x, gridAA.y));
          available *= step(0.001, grid.x) * step(0.0, grid.y);
          float frame = insideRectangle(windowCell, extent + vec2(0.035, 0.038), gridAA) * available;
          float glass = insideRectangle(windowCell, extent - vec2(0.014), gridAA) * available;
          float shutterOpen = step(0.48, cellVariation(floor(grid) + vec2(2.0, 7.0)));
          float shutterLouver = smoothstep(0.15, 0.36, fract(windowCell.y * 37.0));
          float reflectance = smoothstep(0.01, 0.32, windowCell.y + windowCell.x * 0.23);
          float variation = cellVariation(floor(grid) + floor(vColor.rg * 1000.));
          vec3 pane = mix(vec3(.034, .062, .08), vec3(.26,.32,.38), reflectance);
          pane *= .56 + variation * .74;
          if (!palace && !warehouse) {
            float shutter = (1.0 - shutterOpen) * step(0.02, windowCell.y);
            pane = mix(pane, vec3(0.165, 0.157, 0.133) * (0.75 + 0.25 * shutterLouver), shutter);
          }
          float mullion = 1.0 - smoothstep(0.018, 0.025 + gridAA.x, abs(windowCell.x));
          float crossbar = 1.0 - smoothstep(0.012, 0.022 + gridAA.y, abs(windowCell.y - 0.07));
          float bars = max(mullion, crossbar);
          pane = mix(pane, palace ? vec3(0.16, 0.12, 0.09) : vec3(0.28, 0.26, 0.21), bars * 0.68);
          // Keep the same rooms lit when their tile streams back in.
          if (!warehouse && (palace || grid.y >= 1. || grid.x >= 1.)) {
            float lamp = step(palace ? .62 : .78, variation);
            vec3 light = mix(vec3(1.,.7,.22), vec3(1.,.36,.06), smoothstep(-.25,.3,windowCell.y));
            totalEmissiveRadiance += light * lamp * glass * (1. - bars * .88);
          }
          vec3 frameColor = palace ? vec3(0.57, 0.48, 0.39) : diffuseColor.rgb * 0.52 + vec3(0.16);
          float recess = insideRectangle(windowCell + vec2(.015, .034), extent + vec2(.055,.058),gridAA);
          diffuseColor.rgb *= 1. - .32 * recess;
          diffuseColor.rgb = mix(diffuseColor.rgb, frameColor, frame);
          diffuseColor.rgb = mix(diffuseColor.rgb, pane, glass);
          float sill = insideRectangle(windowCell + vec2(0.,extent.y+.045),vec2(extent.x+.055,.02),gridAA);
          diffuseColor.rgb = mix(diffuseColor.rgb,frameColor*1.18,sill * available);
          if (!palace && !warehouse && grid.y < 1. && grid.x < 1. && metres.y < 3.1) {
            vec2 opening = vec2(windowCell.x, metres.y-1.08);
            float casework = insideRectangle(opening,vec2(.24,1.26),vec2(gridAA.x,metresAA.y));
            float door = insideRectangle(opening,vec2(.205,1.20),vec2(gridAA.x,metresAA.y));
            vec3 wood = mix(vec3(.07,.038,.023),vec3(.11,.12,.12),shutterOpen);
            diffuseColor.rgb = mix(diffuseColor.rgb,frameColor,casework);
            diffuseColor.rgb = mix(diffuseColor.rgb,wood + vec3(.04)*step(.15,opening.y),door);
          }
        }
      }
      #ifdef LOCAL_ROOF
        if ((mode > 4.5 && mode < 5.5) || mode > 8.5) {
          vec2 uv = (worldXZ - tileCorner) / 400.;
          float edge = min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
          vec3 ortho = texture2D(aerial,vec2(uv.x,1.-uv.y)).rgb;
          float ratio = smoothstep(0.,.012,edge) * (mode > 8.5 ? .29 : .14);
          diffuseColor.rgb = mix(diffuseColor.rgb,ortho,ratio);
        }
      #endif`);
};
detailedMaterial.customProgramCacheKey = () => 'boadilla-building-finishes';

const brickColors = [0xb57453, 0xa9644d, 0xb98664, 0xc89268, 0xad6d57, 0xc18a6b];
const plasterColors = [0xe3d5b9, 0xd5cfbc, 0xe7d9c7, 0xc6b298, 0xd7b99a, 0xebdfcc];
const tileColors = [0xc46043, 0xbd5b40, 0xd97a50, 0xc36a4c, 0xc4573e, 0xe48b60];
const flatColors = [0xa36f5a, 0xbd886c, 0xc99979, 0xcaad88, 0x939789];
const limestone = new THREE.Color(0xd0c1ad);
const granite = new THREE.Color(0x9b9080);
const iron = new THREE.Color(0x35312d);

class TileMesh {
  readonly positions: number[] = [];
  readonly colors: number[] = [];
  readonly coordinates: number[] = [];
  readonly finishes: number[] = [];
  readonly detailed: boolean;

  constructor(detailed: boolean) {
    this.detailed = detailed;
  }

  triangle(a: Vertex, b: Vertex, c: Vertex, face: Face) {
    for (const point of [a, b, c]) {
      this.positions.push(...point);
      this.colors.push(face.color.r, face.color.g, face.color.b);
      if (this.detailed) {
        this.coordinates.push(...(face.coordinates?.(point) ?? [0, 0, 0, 0]));
        this.finishes.push(face.finish ?? 0);
      }
    }
  }

  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, face: Face) {
    this.triangle(a, b, c, face);
    this.triangle(a, c, d, face);
  }

  surface(polygon: Point[], y: Plane, face: Face) {
    const [first, ...others] = polygon;
    if (!first) return;
    const point = [first[0], y(first), first[1]] as Vertex;
    for (let i = 0; i + 1 < others.length; i++) {
      const a = others[i];
      const b = others[i + 1];
      const signedArea = (a[0] - first[0]) * (b[1] - first[1]) - (a[1] - first[1]) * (b[0] - first[0]);
      if (Math.abs(signedArea) < 0.00001) continue;
      const va: Vertex = [a[0], y(a), a[1]];
      const vb: Vertex = [b[0], y(b), b[1]];
      if (signedArea < 0) this.triangle(point, va, vb, face);
      else this.triangle(point, vb, va, face);
    }
  }

  mesh() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (this.detailed) {
      geometry.setAttribute('buildingCoordinates', new THREE.Float32BufferAttribute(this.coordinates, 4));
      geometry.setAttribute('buildingFinish', new THREE.Float32BufferAttribute(this.finishes, 1));
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, this.detailed ? detailedMaterial : plainMaterial);
    mesh.name = 'Buildings';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

function seed(text: string) {
  let value = 2166136261;
  for (const letter of text) value = Math.imul(value ^ letter.charCodeAt(0), 16777619);
  return value >>> 0;
}

function ringArea(ring: Point[]) {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i];
    const [nextX, nextZ] = ring[(i + 1) % ring.length];
    sum += x * nextZ - nextX * z;
  }
  return sum * 0.5;
}

function profile(ring: Point[]) {
  let longest = 0;
  let axisX = 1;
  let axisZ = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length <= longest) continue;
    longest = length;
    axisX = (b[0] - a[0]) / length;
    axisZ = (b[1] - a[1]) / length;
  }
  const u = ([x, z]: Point) => x * axisX + z * axisZ;
  const v = ([x, z]: Point) => -x * axisZ + z * axisX;
  const along = ring.map(u);
  const across = ring.map(v);
  const minU = Math.min(...along);
  const maxU = Math.max(...along);
  const minV = Math.min(...across);
  const maxV = Math.max(...across);
  return { u, v, minU, maxU, minV, maxV, axisX, axisZ, width: maxU - minU, depth: maxV - minV };
}

function terrainDatum(ring: Point[], ground: Ground) {
  const samples = ring.map(([x, z]) => ground(x, z)).sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

function clip(polygon: Point[], plane: Plane) {
  const result: Point[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const left = plane(a);
    const right = plane(b);
    if (left >= 0) result.push(a);
    if ((left >= 0) !== (right >= 0)) {
      const fraction = left / (left - right);
      result.push([a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction]);
    }
  }
  return result;
}

function panel(mesh: TileMesh, a: Point, b: Point, width: number, lower: number, upper: number, color: THREE.Color) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 0.08) return;
  const x = (b[1] - a[1]) / length * width;
  const z = (a[0] - b[0]) / length * width;
  const al: Vertex = [a[0], lower, a[1]];
  const bl: Vertex = [b[0], lower, b[1]];
  const ar: Vertex = [a[0] + x, lower, a[1] + z];
  const br: Vertex = [b[0] + x, lower, b[1] + z];
  const alt: Vertex = [al[0], upper, al[2]];
  const blt: Vertex = [bl[0], upper, bl[2]];
  const art: Vertex = [ar[0], upper, ar[2]];
  const brt: Vertex = [br[0], upper, br[2]];
  const face = { color };
  mesh.quad(al, bl, blt, alt, face);
  mesh.quad(br, ar, art, brt, face);
  mesh.quad(ar, al, alt, art, face);
  mesh.quad(bl, br, brt, blt, face);
  mesh.quad(alt, blt, brt, art, face);
}

function palaceFacade(mesh: TileMesh, a: Point, b: Point, base: number, eave: number, bays: number, main: boolean) {
  panel(mesh, a, b, 0.16, eave - 0.52, eave - 0.20, limestone);
  panel(mesh, a, b, 0.23, eave - 0.23, eave + 0.03, limestone);
  panel(mesh, a, b, 0.12, base - 0.50, base + 1.15, granite);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const point = (fraction: number, offset = 0): Point => [
    a[0] + (b[0] - a[0]) * fraction + (b[1] - a[1]) / length * offset,
    a[1] + (b[1] - a[1]) * fraction - (b[0] - a[0]) / length * offset,
  ];
  const pilasters = main && bays >= 7 ? [0.018, 0.268, 0.732, 0.982] : [0.045, 0.955];
  for (const corner of pilasters) {
    panel(mesh, point(corner - 0.38 / length), point(corner + 0.38 / length), 0.16, base + 1.1, eave - 0.52, limestone);
  }
  if (!main || bays < 7) return;
  const portalHalfWidth = Math.min(1.55, length * 0.08) / length;
  panel(mesh, point(0.5 - portalHalfWidth, 0.05), point(0.5 + portalHalfWidth, 0.05), 0.24, base - 0.25, base + 3.45, iron);
  for (const sideDoor of [0.167, 0.833]) {
    const doorHalfWidth = 0.96 / length;
    panel(mesh, point(sideDoor - doorHalfWidth, 0.05), point(sideDoor + doorHalfWidth, 0.05), 0.18,
      base - 0.1, base + 3.35, iron);
    panel(mesh, point(sideDoor - doorHalfWidth - 0.30 / length), point(sideDoor + doorHalfWidth + 0.30 / length), 0.32,
      base + 3.35, base + 3.57, limestone);
  }
  for (const side of [-1, 1]) {
    const center = 0.5 + side * (portalHalfWidth + 0.42 / length);
    panel(mesh, point(center - 0.35 / length), point(center + 0.35 / length), 0.64, base - 0.4, base + 4.1, limestone);
    panel(mesh, point(center - 0.29 / length), point(center + 0.29 / length), 0.40, base + 4.35, base + 7.5, limestone);
  }
  panel(mesh, point(0.5 - portalHalfWidth - 1.0 / length), point(0.5 + portalHalfWidth + 1.0 / length),
    0.88, base + 4.0, base + 4.38, limestone);
  panel(mesh, point(0.5 - portalHalfWidth - 0.7 / length, 0.76), point(0.5 + portalHalfWidth + 0.7 / length, 0.76),
    0.12, base + 4.38, base + 5.05, iron);
  panel(mesh, point(0.5 - portalHalfWidth - 0.8 / length), point(0.5 + portalHalfWidth + 0.8 / length),
    0.30, base + 7.45, base + 7.74, limestone);
  // The segmented arch is recessed into the wall above the entrance balcony.
  for (let i = 0; i < 10; i++) {
    const f0 = i / 10;
    const f1 = (i + 1) / 10;
    const left = point(0.5 + (2 * f0 - 1) * (portalHalfWidth + 0.75 / length), 0.29);
    const right = point(0.5 + (2 * f1 - 1) * (portalHalfWidth + 0.75 / length), 0.29);
    const from = base + 7.65 + 1.0 * Math.sin(Math.PI * f0);
    const to = base + 7.65 + 1.0 * Math.sin(Math.PI * f1);
    mesh.quad([left[0], from - 0.17, left[1]], [left[0], from, left[1]],
      [right[0], to, right[1]], [right[0], to - 0.17, right[1]], { color: limestone });
  }
}

function addPart(mesh: TileMesh, building: Building, part: BuildingPart, ground: Ground, buildingSeed: number, palaceBase: number | undefined) {
  const rings = part.rings.map((ring, index) => {
    const counterclockwise = ringArea(ring) > 0;
    return counterclockwise === (index === 0) ? ring : ring.slice().reverse();
  });
  const outer = rings[0];
  if (!outer || outer.length < 3 || Math.abs(ringArea(outer)) < 0.05) return;
  const shape = profile(outer);
  const area = ringArea(outer);
  const palace = palaceBase !== undefined && part.floors >= 3;
  const palaceWing = palaceBase !== undefined && part.floors === 1 && outer.length === 4;
  const tower = palace && part.floors >= 4;
  const warehouse = building.kind === 'industrial';
  const brick = palace || (!warehouse && buildingSeed % 10 < 6);
  const colorIndex = (buildingSeed >>> 5) % brickColors.length;
  const baseColor = new THREE.Color(palace || palaceWing ? 0xc98e85 : warehouse ? 0xc5c2b1
    : (brick ? brickColors : plasterColors)[colorIndex]);
  const variation = 0.96 + (seed(`${area.toFixed(1)}`) % 8) * 0.012;
  baseColor.multiplyScalar(variation);
  const regular = rings.length === 1 && area > shape.width * shape.depth * 0.78;
  const pitched = tower || (!palace && !warehouse && regular && Math.min(shape.width, shape.depth) >= 3.5
    && (buildingSeed >>> 8) % 10 < (part.floors <= 3 ? 8 : 3));
  const smallerSpan = Math.min(shape.width, shape.depth);
  const rise = pitched ? Math.min(tower ? 1.8 : 3.4, smallerSpan * (tower ? 0.26 : 0.18)) : 0;
  const pitch = rise / Math.max(smallerSpan * 0.5, 0.1);
  const base = palace ? palaceBase : terrainDatum(outer, ground);
  if (!Number.isFinite(base)) return;
  const nominal = part.floors * (warehouse ? 3.9 : 2.88) + 0.46;
  const eave = base + Math.max(2.15, part.height === undefined ? nominal : part.height - rise * 0.68);
  const planes: Plane[] = pitched ? [
    (point) => Math.max(0, shape.v(point) - shape.minV) * pitch + eave,
    (point) => Math.max(0, shape.maxV - shape.v(point)) * pitch + eave,
    (point) => Math.max(0, shape.u(point) - shape.minU) * pitch + eave,
    (point) => Math.max(0, shape.maxU - shape.u(point)) * pitch + eave,
  ] : [() => eave];
  const roofAt = (point: Point) => Math.min(...planes.map((plane) => plane(point)));
  const roofColor = new THREE.Color(tower ? 0x826149 : palace ? 0xa57960
    : pitched ? tileColors[(buildingSeed >>> 4) % tileColors.length] : flatColors[(buildingSeed >>> 3) % flatColors.length]);
  const roofFace: Face = {
    color: roofColor,
    finish: pitched ? 5 : 9,
    coordinates: ([x, , z]) => [shape.u([x, z]), shape.v([x, z]), 0, 0],
  };
  const contours = rings.map((ring) => ring.map(([x, z]) => new THREE.Vector2(x, z)));
  const points = rings.flat();
  for (const face of THREE.ShapeUtils.triangulateShape(contours[0], contours.slice(1))) {
    const triangle = face.map((index) => points[index]);
    for (const plane of planes) {
      let region = triangle;
      for (const other of planes) {
        if (plane === other || region.length < 3) continue;
        region = clip(region, (point) => other(point) - plane(point));
      }
      mesh.surface(region, plane, roofFace);
    }
  }

  const shade = baseColor.clone().multiplyScalar(0.87);
  for (const [ringIndex, ring] of rings.entries()) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (length < 0.05) continue;
      const bayWidth = palace ? 5.2 : warehouse ? 5.1 : 3.0;
      const bays = Math.max(1, palace ? 2 * Math.floor(length / bayWidth / 2) + 1 : Math.round(length / bayWidth));
      const windows = length > (palace ? 2.6 : 2.4) && (ringIndex === 0 || length > 4);
      const wallFace: Face = {
        color: ringIndex === 0 ? baseColor : shade,
        finish: tower ? 8 : windows ? (palace || palaceWing ? 6 : warehouse ? 7 : brick ? 1 : 2) : brick ? 3 : 4,
        coordinates: ([x, y, z]) => {
          const across = ((x - a[0]) * dx + (z - a[1]) * dz) / length;
          if (tower) return [across, y - base, across / length, (y - eave + 3.65) / 3.65];
          const floorHeight = (eave - base - (palace ? 1.4 : 0)) / (palace ? 3 : part.floors);
          return [across, y - base, across / length * bays, (y - base - (palace ? 0.9 : 0.1)) / floorHeight];
        },
      };
      const sections = Math.ceil(length / (mesh.detailed ? 5 : 12));
      for (let section = 0; section < sections; section++) {
        const start = section / sections;
        const end = (section + 1) / sections;
        const left: Point = [a[0] + dx * start, a[1] + dz * start];
        const right: Point = [a[0] + dx * end, a[1] + dz * end];
        const leftRoof = roofAt(left);
        const rightRoof = roofAt(right);
        const leftGround = Math.min(leftRoof - 0.28, ground(...left) - 0.3);
        const rightGround = Math.min(rightRoof - 0.28, ground(...right) - 0.3);
        mesh.quad([left[0], leftGround, left[1]], [left[0], leftRoof, left[1]],
          [right[0], rightRoof, right[1]], [right[0], rightGround, right[1]], wallFace);
      }
      if (palace && ringIndex === 0) {
        if (mesh.detailed) palaceFacade(mesh, a, b, base, eave, bays, !tower);
        if (!tower) panel(mesh, a, b, -0.22, eave, eave + 0.62, limestone);
      } else if (mesh.detailed && ringIndex === 0 && outer.length <= 8 && area >= 40) {
        if (pitched && length >= 2.5) {
          const bottom = eave - 0.18;
          panel(mesh, a, b, 0.09, bottom, bottom + 0.12, shade);
        } else if (!pitched && (buildingSeed >>> 12) % 4 !== 0) {
          panel(mesh, a, b, -0.16, eave, eave + 0.32, baseColor);
        }
        if (!warehouse && part.floors >= 2 && length >= 8 && (buildingSeed >>> 16) % 5 === 0) {
          const balconyLevel = base + (eave - base) / part.floors;
          const width = Math.min(1.2, length / bays * 0.44);
          for (let bay = 0; bay < bays; bay += 2) {
            const offset = (bay + 0.5) / bays;
            const left: Point = [a[0] + dx * (offset - width / length), a[1] + dz * (offset - width / length)];
            const right: Point = [a[0] + dx * (offset + width / length), a[1] + dz * (offset + width / length)];
            panel(mesh, left, right, 0.58, balconyLevel - 0.22, balconyLevel, shade);
            const nx = dz / length * 0.56;
            const nz = -dx / length * 0.56;
            panel(mesh, [left[0] + nx, left[1] + nz], [right[0] + nx, right[1] + nz],
              0.04, balconyLevel + 0.71, balconyLevel + 0.78, iron);
          }
        }
      }
    }
  }
}

// Callers that supply an optional roof texture need uniforms local to their tile.
function roofMaterial(photo: RoofPhoto) {
  const material = detailedMaterial.clone();
  material.defines = { ...material.defines, LOCAL_ROOF: 1 };
  material.onBeforeCompile = (shader, renderer) => {
    detailedMaterial.onBeforeCompile(shader, renderer);
    shader.uniforms.aerial = { value: photo.texture };
    shader.uniforms.tileCorner = { value: new THREE.Vector2(photo.x, photo.z) };
  };
  material.customProgramCacheKey = () => 'boadilla-aerial-roofs';
  material.userData.tileOwned = true;
  return material;
}

export function createBuildings(data: unknown, ground: Ground, detailed: boolean, photo?: RoofPhoto): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Building tile';
  if (!Array.isArray(data)) return group;
  const mesh = new TileMesh(detailed);
  for (const building of data as Building[]) {
    const buildingSeed = seed(building.id);
    const main = building.kind === 'palace' ? building.parts.find((part) => part.floors === 3) : undefined;
    const palaceBase = main ? terrainDatum(main.rings[0], ground) : undefined;
    for (const part of building.parts) addPart(mesh, building, part, ground, buildingSeed, palaceBase);
  }
  if (mesh.positions.length > 0) {
    const buildings = mesh.mesh();
    if (detailed && photo) buildings.material = roofMaterial(photo);
    group.add(buildings);
  }
  return group;
}
