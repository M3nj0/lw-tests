import { test, expect } from '@playwright/test'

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
  await page.route('**/terrain/2_-1.webp', async route => {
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
