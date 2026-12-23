import assert from 'node:assert/strict'
import test from 'node:test'
import { searchAddresses } from '../src/editor/address-search.ts'

const streets = [
  ['Avenida de Adolfo Suárez', 874.86, -369.31, 49.2],
  ['Avenida de España', 800, -350, 70],
  ['M-513', 744, 32, 180],
]

test('street search accepts accents, abbreviations and a written address', () => {
  assert.deepEqual(searchAddresses(streets, 'Avda. de Adolfo Suarez 12, 28660 Boadilla del Monte'), [streets[0]])
  assert.deepEqual(searchAddresses(streets, 'españa'), [streets[1]])
  assert.deepEqual(searchAddresses(streets, 'M-513'), [streets[2]])
  assert.deepEqual(searchAddresses(streets, 'unmapped street'), [])
})
