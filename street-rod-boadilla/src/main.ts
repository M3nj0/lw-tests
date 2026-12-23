import { mountEditor } from './editor/index.ts'

const host = document.querySelector<HTMLElement>('#app')
if (host) {
  const unmount = mountEditor(host)
  import.meta.hot?.dispose(unmount)
}
