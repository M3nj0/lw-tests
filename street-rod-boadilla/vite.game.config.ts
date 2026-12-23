import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { gameMapPacks } from './game/map-packs.mjs'

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))

export default defineConfig({
  root: path('./game/'),
  base: './',
  appType: 'mpa',
  publicDir: false,
  cacheDir: path('./node_modules/.vite-game/'),
  plugins: [gameMapPacks(path('./public/'), path('./game/map-attribution.md'))],
  server: { port: 5174, strictPort: true, fs: { allow: [path('./')] } },
  preview: { port: 4174, strictPort: true },
  build: {
    outDir: path('./dist-game/'),
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'three-core', test: /three\.core\.js$/ }] },
      },
    },
  },
})
