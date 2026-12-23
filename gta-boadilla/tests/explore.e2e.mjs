import { test, expect } from '@playwright/test'

test('the town, woodland and distant island load painted terrain without aerial photographs', async ({page}) => {
  const photos = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (/^\/terrain\/(base|-?\d+_-?\d+)\.webp$/.test(path)) photos.push(path)
  })
  await page.goto('/')
  const world = page.locator('#world')
  await expect(world).toHaveAttribute('data-ready', 'true')
  await page.keyboard.press('m')
  await page.getByRole('button', {name:'Monte de Boadilla', exact:true}).click()
  await expect(page.locator('#district')).toHaveText('Monte de Boadilla')
  await expect(world).toHaveAttribute('data-evicted', /^[1-9]/)
  await page.locator('#mode').click()
  await page.locator('[data-view="island"]').click()
  await expect(world).toHaveAttribute('data-tiles', '0')
  expect(photos).toEqual([])
})

test('the toolbar opens all map credits without source notes over the city', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('#world')).toHaveAttribute('data-ready', 'true')
  expect(await page.locator('#hud').innerText()).not.toMatch(/OpenStreetMap|IGN|Catastro|Créditos/i)
  const sources = page.getByRole('navigation').getByRole('button', { name: 'Fuentes y créditos' })
  await sources.press('Enter')
  const credits = page.getByRole('dialog', { name: 'Cartografía' })
  await expect(credits).toBeVisible()
  await expect(credits.getByRole('link', { name: 'OpenStreetMap contributors' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
  await expect(credits).toContainText('IGN y OA CNIG')
  await expect(credits).toContainText('Dirección General del Catastro')
  await page.keyboard.press('Escape')
  await expect(credits).toBeHidden()
  await expect(sources).toBeFocused()
})

test('the toolbar leaves the compass clear on small landscape screens', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('#world')).toHaveAttribute('data-ready', 'true')
  for (const [width, height] of [[820,610], [568,320]]) {
    await page.setViewportSize({width, height})
    const compass = await page.locator('#compass').boundingBox()
    const tools = await page.getByRole('navigation').boundingBox()
    expect(compass.x + compass.width).toBeLessThan(tools.x)
  }
})

test('the amber location arrow matches the position marker in the atlas', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('#world')).toHaveAttribute('data-ready', 'true')
  const arrow = await page.locator('#radar .arrow').evaluate(el => getComputedStyle(el).fill)
  const [red,green,blue] = arrow.match(/\d+/g).map(Number)
  expect(red).toBeGreaterThan(green)
  expect(green).toBeGreaterThan(blue)
  await page.keyboard.press('m')
  await expect(page.locator('#you')).toHaveCSS('background-color', arrow)
})

test('the map keeps local directions without a town banner or postcode', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('#world')).toHaveAttribute('data-ready','true')
  const town = /boadilla\s*del monte|28660/i
  expect(await page.title()).not.toMatch(town)
  expect(await page.locator('#loading').textContent()).not.toMatch(town)
  expect(await page.locator('#hud').innerText()).not.toMatch(town)
  await page.keyboard.press('m')
  await page.locator('#places').getByRole('button', {name:'Playa del Sur'}).click()
  await expect(page.locator('#district')).toHaveText('Playa del Sur')
  await expect(page.locator('#street')).toBeEmpty()
  await page.locator('#mode').click()
  await page.locator('[data-view="island"]').click()
  await expect(page.locator('#mode-name')).toHaveText('Vista de la isla')
  await expect(page.locator('.address')).toBeHidden()
  await expect(page.locator('#radar')).toBeVisible()
})

test('a visitor can fly, open the map, jump to the beach and return to the palace', async ({page}) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', r => { if (!r.ok() && r.status() !== 304) errors.push(r.url()) })
  await page.goto('/')
  const world = page.locator('#world')
  await expect(world).toHaveAttribute('data-ready', 'true')
  await expect(page.locator('#district')).toContainText('Casco')
  const start = await world.getAttribute('data-position')
  await page.keyboard.down('w')
  await expect.poll(() => world.getAttribute('data-position')).not.toBe(start)
  await page.keyboard.up('w')
  await page.keyboard.press('m')
  await page.getByRole('button', { name: /Playa/ }).first().click()
  await expect(page.locator('#district')).toContainText('Playa')
  await expect(world).toHaveAttribute('data-evicted', /^[1-9]/)
  await page.getByRole('button', {name:'Abrir mapa', exact:true}).click()
  await page.getByRole('button', {name:/Palacio/}).first().click()
  await expect(page.locator('#district')).toContainText('Casco')
  await page.keyboard.press('h')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  expect(errors).toEqual([])
})

test('search travels to a real street and the visitor can exit a clean camera view', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('#world')).toHaveAttribute('data-ready','true')
  await page.locator('#radar').click()
  await page.locator('#query').fill('angel nieto')
  await page.getByRole('button',{name: 'Avenida de Ángel Nieto'}).click()
  await expect(page.locator('#street')).toContainText('Ángel Nieto')
  await page.keyboard.press('v')
  await expect(page.locator('#mode-name')).toHaveText('A pie')
  await page.keyboard.press('c')
  await expect(page.locator('#hud')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('#hud')).toBeVisible()
  await page.getByRole('button',{name:'Cambiar vista'}).click()
  await page.locator('[data-view="island"]').click()
  await expect(page.locator('#world')).toHaveAttribute('data-tiles','0')
})

test('touch mode opens the atlas and fits both it and the island on screen', async ({browser}) => {
  const page = await browser.newPage({ viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true })
  await page.goto('/')
  await expect(page.locator('#world')).toHaveAttribute('data-ready','true')
  await page.getByRole('button', { name: 'Fuentes y créditos' }).tap()
  await expect(page.getByRole('dialog', { name: 'Cartografía' })).toBeVisible()
  await page.getByRole('button', { name: 'Cerrar créditos' }).tap()
  await page.locator('#open-map').tap()
  await expect(page.locator('#places')).toBeInViewport()
  await page.locator('#places button').last().tap()
  await expect(page.locator('#mode-name')).toHaveText('Vista de la isla')
  await expect(page.locator('.address')).toBeHidden()
  await expect.poll(async () => Number((await page.locator('#world').getAttribute('data-position')).split(',')[2])).toBeGreaterThan(19000)
  await page.locator('#mode').tap()
  await page.locator('[data-view="air"]').tap()
  await expect(page.locator('#district')).toContainText('Casco')
  await page.close()
})

test('the initial viewpoint names the palace alongside the historic district', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('#world')).toHaveAttribute('data-ready','true')
  await expect(page.locator('#street')).toHaveText('Palacio del Infante Don Luis', {timeout: 2000})
})

test('some palace windows glow amber on the shaded facade at street level', async ({page}) => {
  await page.goto('/')
  const world = page.locator('#world')
  await expect(world).toHaveAttribute('data-ready', 'true')
  await page.keyboard.press('v')
  await expect(page.locator('#mode-name')).toHaveText('A pie')
  // Sample the upper floors between the roof and the doors, away from the sky and HUD.
  const lit = await world.evaluate(async canvas => {
    await new Promise(requestAnimationFrame)
    const ctx = document.createElement('canvas').getContext('2d')
    const { width, height } = canvas
    ctx.drawImage(canvas, width * .25, height * .27, width * .5, height * .17, 0, 0, 300, 60)
    const pixels = ctx.getImageData(0, 0, 300, 60).data
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 230 && pixels[i+1] > 145 && pixels[i+1] - pixels[i+2] > 55) count++
    }
    return count
  })
  expect(lit).toBeGreaterThan(30)
  expect(lit).toBeLessThan(300 * 60 / 4)
})

test('an unavailable 3D context provides a Spanish explanation and an option to retry', async ({page}) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type === 'webgl2' ? null : getContext.call(this, type, ...args)
    }
  })
  await page.goto('/')
  await expect(page.getByRole('button',{name:'Volver a intentar'})).toBeVisible()
  await expect(page.locator('#load-text')).toContainText('Activa', {timeout: 2000})
})

test('the map shortcut leaves the search field ready for the first letter', async ({page}) => {
  await page.goto('/')
  await expect(page.locator('#world')).toHaveAttribute('data-ready','true')
  await page.keyboard.press('m')
  await expect(page.getByRole('searchbox')).toHaveValue('', { timeout: 1500 })
  await page.keyboard.type('monteprincipe')
  await expect(page.locator('#places')).toContainText('Montepríncipe')
})

test('a late tile failure is reported and retried even when the camera stays still', async ({page}) => {
  const { promise: waiting, resolve: release } = Promise.withResolvers()
  // The palace ground now depends on the vector tile containing its land cover.
  await page.route('**/geo/2_-1.json', async route => {
    await waiting
    await route.abort()
  }, { times: 1 })
  await page.goto('/')
  const world = page.locator('#world')
  await expect(world).toHaveAttribute('data-tiles', '48')
  release()
  await expect(world).toHaveAttribute('data-ready','true')
  await expect(page.locator('#status')).toBeVisible({timeout: 2000})
  await expect(world).toHaveAttribute('data-tiles', '49')
  await expect(page.locator('#status')).toBeHidden()
})

test('the keys, the mouse and the wheel move the camera as in other 3D maps', async ({page}) => {
  await page.goto('/')
  const world = page.locator('#world')
  await expect(world).toHaveAttribute('data-ready','true')
  // Reads the camera once it has come to rest.
  async function rest() {
    let last
    await expect.poll(async () => {
      const before = last
      last = await world.getAttribute('data-position')
      return last === before
    }, {intervals: [400]}).toBe(true)
    const [x, z, height, heading] = last.split(',').map(Number)
    return {x, z, height, heading}
  }
  async function drag(button, dx, dy) {
    const {width, height} = page.viewportSize()
    await page.mouse.move(width / 2, height * .6)
    await page.mouse.down({button})
    await page.mouse.move(width / 2 + dx, height * .6 + dy, {steps: 5})
    await page.mouse.up({button})
  }
  const start = await rest()
  expect(start).toEqual({x: 969, z: -240, height: 57, heading: 293})
  await page.keyboard.press('ArrowUp')
  const ahead = await rest()
  expect(ahead.heading).toBe(start.heading)
  expect(ahead.x).toBeLessThan(start.x)
  await page.keyboard.press('ArrowDown')
  await rest()
  await page.keyboard.press('Shift+ArrowRight')
  const turned = await rest()
  expect(turned.heading).toBeCloseTo(start.heading + 15, 1)
  expect(Math.abs(turned.x - start.x)).toBeLessThan(1)
  await page.keyboard.press('e')
  expect((await rest()).height).toBeGreaterThan(start.height)

  await page.keyboard.press('r')
  await drag('left', 0, 100)
  const pulled = await rest()
  expect(pulled.heading).toBe(start.heading)
  expect(pulled.x).toBeLessThan(start.x)

  await page.keyboard.press('r')
  await drag('right', 100, 0)
  expect((await rest()).heading).toBeGreaterThan(start.heading + 5)

  for (let i = 0; i < 9; i++) await page.keyboard.press('Shift+ArrowDown')
  // The reported position does not include the tilt, so allow its nine steps to finish.
  await page.waitForTimeout(3000)
  const above = await rest()
  const {width, height} = page.viewportSize()
  await page.mouse.move(width / 2, height / 2)
  await page.mouse.wheel(0, -300)
  const closer = await rest()
  expect(closer.height).toBeLessThan(above.height * .8)
  // Looking straight down, zooming at the center only descends.
  expect(Math.hypot(closer.x - above.x, closer.z - above.z)).toBeLessThan(1)
  await expect(page.locator('#drag-hint')).toHaveText('Arrastrar')
  await page.keyboard.press('v')
  await expect(page.locator('#drag-hint')).toHaveText('Mirar')
})
