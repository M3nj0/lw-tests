import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { build } from 'vite'
import { ORIGIN, SPAN, TILE, tileCorner } from '../../src/map.ts'

// Bundle the viewer's actual canvas painters for use offline in headless Chrome.
const [{ output }] = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  build: {
    write: false,
    lib: { entry: 'src/landscape.ts', name: 'landscape', formats: ['iife'] },
  },
})
const read = path => JSON.parse(readFileSync('public/' + path + '.json', 'utf8'))
const geo = new Set(read('geo/index'))
const land = read('terrain/index').map(key => ({
  key, corner: tileCorner(key),
  data: geo.has(key) ? read('geo/' + key) : { roads: [], areas: [] },
}))
const roofs = read('buildings/index').flatMap(key => read('buildings/' + key))
  .flatMap(building => building.parts.map(part => part.rings))
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' })
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: output[0].code })
  const url = await page.evaluate(({ land, roofs, origin, span, tile }) => {
    const canvas = document.createElement('canvas')
    const scale = 144 / tile
    canvas.width = canvas.height = span * scale
    const ctx = canvas.getContext('2d', { alpha: false })
    ctx.scale(scale, scale)
    ctx.translate(-origin, -origin)
    for (const { key, corner: [x,z], data } of land) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(x,z,tile,tile)
      ctx.clip()
      landscape.paintSurface(ctx, key, data)
      ctx.restore()
    }

    // At island scale the individual 3D buildings are unloaded.
    ctx.fillStyle = '#c77151'
    for (const rings of roofs) {
      ctx.beginPath()
      for (const ring of rings) {
        ctx.moveTo(...ring[0])
        for (let i=1; i<ring.length; i++) ctx.lineTo(...ring[i])
        ctx.closePath()
      }
      ctx.fill('evenodd')
    }
    return canvas.toDataURL('image/webp', .94)
  }, { land, roofs, origin: ORIGIN, span: SPAN, tile: TILE })
  writeFileSync(process.argv[2] ?? 'public/terrain/painted.webp', Buffer.from(url.split(',')[1], 'base64'))
} finally {
  await browser.close()
}
