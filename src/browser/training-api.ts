import type { TrainingApi } from '@/application/training-api'
import { createTrainingApplication } from '@/application/training-application'
import shortcutCatalog from '@/models/shortcut-catalog'
import { createGameSessionBootstrap } from '@/stores/game-session'
import {
  createGameSessionStoragePersistence,
  loadGameSessionStorage,
} from '@/stores/game-session-storage'
import type { Shortcut } from '@/types/interfaces'
import { createKeyboardLock } from '@/utils/lock-keyboard'
import sample from '@/utils/sample'
import toggleFullscreen from '@/utils/toggle-fullscreen'
import { weightedSampleKey } from '@/utils/weighted-sample'

export const createBrowserTrainingDeps = () => ({
  isFullscreenMode: () => !!document.fullscreenElement,
  sample,
  weightedSampleKey,
  scheduleRestartTyping: (callback: () => void) => {
    const timeout = setTimeout(
      callback,
      import.meta.env.MODE === 'test' ? 0 : 1000,
    )
    return () => clearTimeout(timeout)
  },
  toggleFullscreen: () => {
    void toggleFullscreen().catch(() => undefined)
  },
  confirmRestoreExcluded: () =>
    confirm(
      'すべてのショートカットキーが出題されるようになります。\nよろしいですか？',
    ),
  ...createGameSessionStoragePersistence(),
})

/** Compose the application with browser persistence and optional capabilities. */
export const createBrowserTrainingApi = (
  shortcuts?: readonly Shortcut[],
): TrainingApi => {
  const { selectedTool, selectedCategories, removedIds, answeredHistory } =
    loadGameSessionStorage()
  const deps = createBrowserTrainingDeps()
  const bootstrap = createGameSessionBootstrap({
    tool: selectedTool,
    categories: selectedCategories,
    selectedShortcuts: shortcutCatalog.searchShortcuts({
      tool: selectedTool,
      categories: selectedCategories,
    }),
    removedIds,
    answeredHistory,
    isFullscreenMode: deps.isFullscreenMode(),
    ...(shortcuts ? { shortcuts: [...shortcuts] } : {}),
  })

  return createTrainingApplication({
    bootstrap,
    deps,
    subscribeProgress: deps.subscribeProgress,
    subscribeFullscreen: (listener) => {
      window.addEventListener('fullscreenchange', listener)
      return () => window.removeEventListener('fullscreenchange', listener)
    },
    createKeyboardLock,
  })
}
