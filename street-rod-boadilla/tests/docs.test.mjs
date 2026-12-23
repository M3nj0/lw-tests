import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import test from 'node:test'

const ignored = new Set(['.git', '.tmp', 'coverage', 'dist', 'dist-game', 'node_modules', 'playwright-report', 'test-results'])

function markdownFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (ignored.has(entry.name)) return []
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return markdownFiles(path)
    return entry.isFile() && path.endsWith('.md') ? [path] : []
  })
}

const pages = new Map(markdownFiles('.').map(file => {
  const contents = readFileSync(file, 'utf8').replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '')
  const links = [...contents.matchAll(/\]\(([^)#\s]+)/g)]
    .map(([, target]) => target)
    .filter(target => !/^(?:[\w+.-]+:|\/)/.test(target))
    .map(target => relative('.', resolve(dirname(file), decodeURI(target))))
  return [file, new Set(links)]
}))

test('relative documentation links point to existing files or directories', () => {
  const missing = []
  for (const [file, links] of pages) {
    for (const target of links) {
      if (!existsSync(target)) missing.push({ file, target })
    }
  }
  assert.deepEqual(missing, [])
})

test('README indexes lead to child indexes and nearby development guides', () => {
  assert.ok(pages.has('README.md'))
  for (const file of pages.keys()) {
    if (file === 'README.md') continue
    const directory = dirname(file)
    if (file === join(directory, 'README.md')) {
      const parent = join(dirname(directory), 'README.md')
      assert.ok(pages.get(parent)?.has(file), `${parent} must link to ${file}`)
    }
    if (file === join(directory, 'DEVELOPMENT.md')) {
      const index = join(directory, 'README.md')
      assert.ok(pages.get(index)?.has(file), `${index} must link to ${file}`)
    }
  }
})
