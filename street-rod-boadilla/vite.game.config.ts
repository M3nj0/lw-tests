import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { gameMapPacks } from './game/map-packs.mjs'
import { gameCalibration } from './game/calibration.mjs'

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))

export default defineConfig({
  root: path('./game/'),
  base: './',
  appType: 'mpa',
  publicDir: false,
  cacheDir: path('./node_modules/.vite-game/'),
  plugins: [gameMapPacks(path('./public/'), path('./game/map-attribution.md')), gameCalibration(path('./.tmp/'))],
  server: {
    port: 5174, strictPort: true,
    fs: {
      allow: [path('./')],
      // Keep Vite's default exclusions as well as the local capture and its draft.
      deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
        '**/.tmp/calibration-track-2.json', '**/.tmp/calibration-track-2-armed',
        '**/.tmp/calibration.json', '**/.tmp/calibration-armed', '**/.tmp/calibration-write-*/**'],
    },
  },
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
