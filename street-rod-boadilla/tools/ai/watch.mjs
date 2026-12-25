// npm run ai:watch -- --run <name> [--lines 20]
import { existsSync } from 'node:fs'
import { readProgress } from './trainer.mjs'
import { describe, folderOf, numberFrom, readOptions } from './runs.mjs'

try {
  const { run, lines } = readOptions(['run', 'lines']), folder = folderOf(run)
  if (!existsSync(folder)) throw new Error(`There is no run ${run}`)
  for (const line of readProgress(folder).slice(-numberFrom(lines, 'lines', 20))) console.log(describe(line))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
