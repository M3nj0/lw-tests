import { Worker } from 'node:worker_threads'

const batch = 4

// Workers that drive genomes side by side. The answers come back in the order of the jobs, whoever drove them.
export async function createPool(count, workerData) {
  const workers = Array.from({ length: count }, () => new Worker(new URL('./worker.mjs', import.meta.url), { workerData }))
  let failed, fail = () => {}
  for (const worker of workers) worker.on('error', error => fail(failed ??= error))
  const guard = start => new Promise((resolve, reject) => {
    if (failed) return reject(failed)
    fail = reject
    start(resolve)
  })
  await guard(resolve => {
    let waiting = count
    for (const worker of workers) worker.once('message', () => { if (!--waiting) resolve() })
  })
  return {
    run: jobs => guard(resolve => {
      const results = new Array(jobs.length)
      let next = 0, left = jobs.length, busy = 0
      if (!left) return resolve({ results, busy })
      for (const worker of workers) {
        const send = () => {
          const from = next, share = jobs.slice(from, next += batch)
          if (share.length) worker.postMessage(share.map((job, i) => ({ ...job, id: from + i })))
          else worker.off('message', receive)
        }
        const receive = answer => {
          busy += answer.busy
          for (const { id, ...result } of answer.results) results[id] = result
          left -= answer.results.length
          send()
          if (!left) resolve({ results, busy })
        }
        worker.on('message', receive)
        send()
      }
    }),
    close: () => Promise.all(workers.map(worker => worker.terminate())),
  }
}
