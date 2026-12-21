import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'

const ignored = new Set(['.cache', '.git', '.venv', 'dist', 'node_modules', 'test-results', 'playwright-report'])
function markdown(dir) {
  return readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    if (ignored.has(entry.name)) return []
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return markdown(path)
    return entry.name.endsWith('.md') ? [path] : []
  })
}

const pages = new Map(markdown('.').map(file => {
  const links = [...readFileSync(file, 'utf8').matchAll(/\]\(([^)#\s]+)/g)]
    .map(match => match[1]).filter(href => !/^\w+:/.test(href))
    .map(href => normalize(join(dirname(file), decodeURI(href))))
  return [file, new Set(links)]
}))

test('every local documentation link leads to an existing file or folder', () => {
  const missing = []
  for (const [file, links] of pages) {
    for (const target of links) if (!existsSync(target)) missing.push({file, target})
  }
  assert.deepEqual(missing, [])
})

test('each README links to its local development guide and each child index', () => {
  assert.ok(pages.has('README.md'))
  for (const file of pages.keys()) {
    if (file === 'README.md') continue
    let index
    if (file.endsWith('/README.md')) index = join(dirname(dirname(file)), 'README.md')
    else if (file.endsWith('DEVELOPMENT.md')) index = join(dirname(file), 'README.md')
    if (index) assert.ok(pages.get(index)?.has(file), `${index} must link to ${file}`)
  }
})
