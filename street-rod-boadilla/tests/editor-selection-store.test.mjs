import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { saveStreetSelection } from '../editor/selections-server.mjs'

const section = {
  tile: '2_-1', roadIndex: 2, segmentIndex: 0, partIndex: 1,
  name: 'Avenida de Adolfo Suárez', highway: 'living_street', widthMeters: 6,
  points: [[810, -316], [830, -320]],
}

test('simultaneous saves publish complete readable records and protect an existing name', async () => {
  const root = await mkdtemp(join(tmpdir(), 'street-selection-test-'))
  const folder = join(root, 'editor', 'selections')
  try {
    const data = { kind: 'street', sections: [section] }
    const [one, two] = await Promise.all([
      saveStreetSelection(root, { ...data, name: 'Palace Approach' }),
      saveStreetSelection(root, { ...data, name: 'Nearby Streets' }),
    ])
    assert.equal(one.filename, 'editor/selections/street-palace-approach.json')
    assert.notEqual(one.filename, two.filename)
    const saved = JSON.parse(await readFile(join(root, one.filename), 'utf8'))
    assert.equal(saved.name, 'Palace Approach')
    assert.deepEqual(saved.streetNames, [section.name])
    assert.deepEqual(saved.sections, [section])

    const collision = { ...data, name: 'New name' }
    const responses = await Promise.allSettled([saveStreetSelection(root, collision), saveStreetSelection(root, collision)])
    assert.equal(responses.filter(result => result.status === 'fulfilled').length, 1)
    assert.equal(responses.find(result => result.status === 'rejected').reason.status, 409)
    await assert.rejects(saveStreetSelection(root, { ...data, name: ' palace approach ' }), { status: 409 })
    await assert.rejects(saveStreetSelection(root, { ...data, name: 'Invalid', sections: [] }), { status: 400 })
  } finally {
    for (const file of await readdir(folder)) await unlink(join(folder, file))
    await rmdir(folder)
    await rmdir(join(root, 'editor'))
    await rmdir(join(root, '.tmp'))
    await rmdir(root)
  }
})
