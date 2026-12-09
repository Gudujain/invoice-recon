import { useEffect, useRef, useState } from 'react'

export function useWorkspaceResource(load, revision = 0) {
  const [state, setState] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ load, revision, data })
      },
      (error) => {
        if (!controller.signal.aborted) setState({ load, revision, error })
      },
    )
    return () => controller.abort()
  }, [load, revision])

  return state?.load === load && state?.revision === revision ? state : null
}

export function useMounted() {
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  return mounted
}
