import { useEffect, useState } from 'react'

export const isActive = (job) => ['queued', 'processing', 'retrying'].includes(job.status)

export default function useJobPolling(load, shouldPoll, revision = 0) {
  const [snapshot, setSnapshot] = useState(null)
  useEffect(() => {
    if (!load) return
    const controller = new AbortController()
    let timer
    async function poll() {
      try {
        const data = await load(controller.signal)
        if (controller.signal.aborted) return
        setSnapshot({ load, data })
        if (shouldPoll(data)) timer = setTimeout(poll, 2000)
      } catch (error) {
        if (controller.signal.aborted) return
        setSnapshot((current) => ({ load, error, data: current?.load === load ? current.data : undefined }))
        if (![401, 403, 404].includes(error.response?.status)) timer = setTimeout(poll, 4000)
      }
    }
    poll()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [load, shouldPoll, revision])
  return snapshot?.load === load ? snapshot : null
}
