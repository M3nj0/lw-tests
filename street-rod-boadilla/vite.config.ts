import { defineConfig } from 'vite'
import { editorSelections } from './editor/selections-server.mjs'

export default defineConfig({
  base: './',
  plugins: [editorSelections()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'three-core', test: /three\.core\.js$/ }] },
      },
    },
  },
})
