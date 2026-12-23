import * as THREE from 'three'
import { clamp, Island, ORIGIN, SIDE, SPAN } from './map.ts'

export async function picture(url: string) {
  const img = new Image()
  img.src = url
  await img.decode()
  return img
}

export function colorTexture(image: HTMLImageElement | HTMLCanvasElement | ImageBitmap) {
  const texture = new THREE.Texture(image)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

function noiseTexture() {
  const grid = new Uint8Array(512 ** 2)
  let seed = 28660
  for (let i = 0; i < grid.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    grid[i] = seed >>> 24
  }
  const map = new THREE.DataTexture(grid, 512, 512, THREE.RedFormat)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipMapLinearFilter
  map.needsUpdate = true
  return map
}

export const grain = noiseTexture()
const haze = new THREE.Color(0xffcfb2)
const sunDirection = new THREE.Vector3(-.24, .45, .96).normalize()
const skyVertex = `
  varying vec3 ray;
  void main() {
    ray = position;
    gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
  }
`
const skyFragment = `
  varying vec3 ray;
  uniform sampler2D clouds;
  uniform vec3 haze;
  uniform vec3 lightDir;
  void main() {
    vec3 n = normalize(ray);
    vec2 uv = vec2(atan(n.z, n.x) * .159155 + .5, asin(n.y) * .31831 + .515);
    vec3 photo = textureLod(clouds, uv, 0.).rgb;
    float cloud = smoothstep(.32, .92, photo.r / max(photo.b, .01));
    float sun = max(dot(n, lightDir), 0.);
    vec3 sky = mix(haze, vec3(.25,.48,.74), smoothstep(.0,.24,n.y));
    sky = mix(sky, vec3(.11,.29,.55), smoothstep(.27,1.,n.y));
    vec3 cotton = mix(vec3(.85,.45,.47), vec3(1.,.9,.68), photo.r);
    sky = mix(sky, cotton, cloud * smoothstep(.0,.075,n.y));
    float glow = pow(sun, 6.) * .6 + pow(sun, 160.) + smoothstep(.9994,.9996,sun);
    sky += vec3(1.,.6,.19) * glow * smoothstep(.0,.09,n.y);
    gl_FragColor = vec4(sky, 1.);
    #include <colorspace_fragment>
  }
`
const seaVertex = `
  varying vec3 world;
  void main() {
    world = (modelMatrix * vec4(position,1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
  }
`
const seaFragment = `
  uniform sampler2D distanceField;
  uniform sampler2D noiseMap;
  uniform vec3 haze;
  uniform vec3 lightDir;
  uniform float time;
  uniform float density;
  varying vec3 world;
  float waves(vec2 pos){
    return texture2D(noiseMap, pos/vec2(440.,150.) + vec2(time*.0009,time*.0026)).r * .55
      + texture2D(noiseMap, pos.yx/vec2(58.,190.) - vec2(time*.003,time*.001)).r * .28
      + texture2D(noiseMap, pos/vec2(50.,28.) - vec2(0.,time*.004)).r * .17;
  }
  void main() {
    vec2 p = world.xz;
    vec2 mapUV = (p - float(${ORIGIN}) + 5.) / float(${SPAN + 10});
    float depth = 520. - texture2D(distanceField, mapUV).r*580.;
    vec3 v = normalize(cameraPosition - world);
    float d = distance(cameraPosition, world);
    float flecks = waves(p);
    float wide = texture2D(noiseMap,p/6200.).r;
    float ripple = sin(depth*.65 + wide*4. + time*1.35);
    float surf = 1. - smoothstep(.5, 5., abs(depth + ripple*1.9 - flecks*2.7));
    surf += (1.-smoothstep(1.,27.,depth)) * smoothstep(.66,.95,ripple) * .65;
    vec3 n = normalize(vec3(waves(p + vec2(.15,0.))-flecks, 1.25, waves(p + vec2(0.,.15))-flecks));
    float specular = pow(max(dot(reflect(-lightDir,n),v),0.),200.);
    float fresnel = pow(1.-max(0.,dot(v,n)),4.);
    vec3 seafloor = mix(vec3(.11,.75,.66),vec3(.012,.43,.48),smoothstep(2.,65.,depth+wide*14.));
    vec3 color = mix(seafloor,vec3(.006,.078,.164),smoothstep(28.,305.,depth+wide*48.));
    float swell = texture2D(noiseMap, p/1000. + vec2(time*.004,time*.002)).r;
    float wavelet = texture2D(noiseMap, p.yx/vec2(880.,3100.) + vec2(time*.001,time*.0003)).r;
    color *= .53 + flecks*.54 + wide*.15 + swell*.14 + wavelet*.16;
    float sparkle = smoothstep(.60,.82,flecks*.56+wavelet*.44);
    color += vec3(.55,.74,.89) * sparkle * .24;
    color = mix(color, haze, .65*fresnel);
    color += specular * vec3(1.,.96,.79) * 2.8;
    color = mix(color, vec3(.91,.97,.94), clamp(surf*(.4+flecks*.9),0.,1.));
    color = mix(color,haze,1.-exp(-density*density*d*d*.72));
    gl_FragColor = vec4(color,1.);
    #include <colorspace_fragment>
  }
`

export function environment(scene: THREE.Scene, island: Island, sky: HTMLImageElement, mobile: boolean) {
  const fog = new THREE.FogExp2(haze, 0.00065)
  scene.fog = fog
  const skyTexture = colorTexture(sky)
  skyTexture.wrapS = THREE.RepeatWrapping
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    uniforms: { clouds: { value: skyTexture }, haze: { value: haze }, lightDir: { value: sunDirection } },
    vertexShader: skyVertex, fragmentShader: skyFragment,
    side: THREE.BackSide, depthWrite: false,
  }))
  dome.frustumCulled = false
  dome.renderOrder = 2
  scene.add(dome)
  const shore = Uint8Array.from(island.shore, d => Math.round(clamp((d + 520) / 580, 0, 1) * 255))
  const distances = new THREE.DataTexture(shore, SIDE, SIDE, THREE.RedFormat)
  distances.magFilter = distances.minFilter = THREE.LinearFilter
  distances.needsUpdate = true
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(65000, 65000).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      vertexShader: seaVertex, fragmentShader: seaFragment,
      uniforms: {
        distanceField: { value: distances }, time: { value: 0 }, noiseMap: { value: grain },
        lightDir: { value: sunDirection }, haze: { value: haze }, density: { value: fog.density },
      },
    }))
  sea.renderOrder = 1
  scene.add(sea)
  const sun = new THREE.DirectionalLight(0xffc187, 4.5)
  const light = new THREE.HemisphereLight(0xe4e0ff, 0xf6c7bd, 1.95)
  const size = mobile ? 1024 : 2048
  sun.shadow.mapSize.set(size, size)
  sun.shadow.normalBias = 0.18
  sun.shadow.radius = 1.6
  sun.shadow.bias = -0.00012
  sun.shadow.camera.near = 10
  sun.shadow.camera.far = 1750
  sun.castShadow = true
  scene.add(sun, light, sun.target)
  const focus = new THREE.Vector3()
  let previousRadius = 0
  return (camera: THREE.PerspectiveCamera, height: number, time: number, dirty: boolean) => {
    const { x, z } = camera.position
    fog.density = .00135 / (1 + Math.max(0, height - 90) * .0028) / (1 + Math.max(0, height - 2800) * .00023)
    sea.material.uniforms.time.value = time
    sea.material.uniforms.density.value = fog.density
    const radius = height < 30 ? 155 : height < 160 ? 350 : 555
    camera.getWorldDirection(focus)
    focus.y = 0
    focus.multiplyScalar(radius * 0.48)
    focus.set(focus.x + x, Math.max(0, island.ground(x, z)), focus.z + z)
    if (radius !== previousRadius || focus.distanceTo(sun.target.position) > radius / 8) {
      previousRadius = radius
      sun.target.position.copy(focus)
      sun.position.copy(focus).addScaledVector(sunDirection, 860)
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius })
      sun.shadow.camera.updateProjectionMatrix()
      dirty = true
    }
    sun.shadow.autoUpdate = false
    if (dirty) sun.shadow.needsUpdate = true
  }
}
