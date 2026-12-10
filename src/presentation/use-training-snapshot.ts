import { useLayoutEffect, useRef, useState } from 'preact/hooks'

import type { TrainingApi } from '@/application/training-api'

/** Keep rendering independent of the API implementation and its mutable internals. */
export default function useTrainingSnapshot(api: TrainingApi) {
  const snapshot = api.getSnapshot()
  const rendered = useRef({ api, snapshot })
  rendered.current = { api, snapshot }
  const [, forceUpdate] = useState(0)

  useLayoutEffect(() => {
    let active = true
    const refresh = () => {
      if (!active || rendered.current.api !== api) {
        return
      }
      const next = api.getSnapshot()
      if (rendered.current.snapshot !== next) {
        rendered.current.snapshot = next
        forceUpdate((value) => value + 1)
      }
    }
    const unsubscribe = api.subscribe(refresh)
    // Catch updates published after render, before the subscription attached.
    refresh()
    return () => {
      active = false
      unsubscribe()
    }
  }, [api])

  return snapshot
}
