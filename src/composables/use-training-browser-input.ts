import { useCallback, useEffect, useMemo } from 'preact/hooks'

import type { TrainingApi } from '@/application/training-api'
import useKeyboardEventListener from '@/composables/use-keyboard-event-listener'
import type { NavigatorExtend } from '@/types/interfaces'
import Keyboard from '@/utils/keyboard'

/** Translate browser input into application commands without owning UI state. */
export const useTrainingBrowserInput = (
  api: TrainingApi,
  inputPaused: boolean,
) => {
  const input = useMemo(() => ({ api, keyboard: new Keyboard() }), [api])

  useEffect(() => {
    const controller = new AbortController()
    const refreshLayout = () => {
      void input.keyboard
        .setKeyboardLayoutMap(
          (navigator as NavigatorExtend).keyboard,
          controller.signal,
        )
        .catch(() => undefined)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshLayout()
      }
    }

    refreshLayout()
    window.addEventListener('focus', refreshLayout)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refreshLayout)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [input])

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      const { altKey, metaKey, shiftKey, ctrlKey } = event
      input.api.commands.pressKey({
        altKey,
        metaKey,
        shiftKey,
        ctrlKey,
        key: input.keyboard.key(event),
      })
    },
    [input],
  )
  const handleKeyUp = useCallback(
    (event: KeyboardEvent) =>
      input.api.commands.releaseKey(input.keyboard.key(event)),
    [input],
  )

  useKeyboardEventListener(
    'keydown',
    handleKeyDown,
    !inputPaused && !api.getSnapshot().isRemovedAll,
  )
  useKeyboardEventListener('keyup', handleKeyUp)
}
