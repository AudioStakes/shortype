import type { TrainingApi, TrainingSnapshot } from '@/application/training-api'
import { FUNCTION_KEY_DESCRIPTION_REGEXP } from '@/constants/key-description-regexp'
import KeyCombination from '@/models/key-combination'
import { createShortcutCatalogSummary } from '@/models/shortcut-catalog-summary'
import {
  createShortcutTrainingSession,
  createShortcutTrainingState,
  type ShortcutTrainingSessionDeps,
} from '@/models/shortcut-training-session'
import type { ShortcutCatalogSummary } from '@/models/shortcut-training-session-summary'
import Keyboard from '@/utils/keyboard'

type TrainingProgress = {
  answeredHistory: Map<string, boolean[]>
  removedIds: Set<string>
}

type KeyboardLock = {
  request(): void
  release(): void
}

type TrainingApplicationOptions = {
  bootstrap: Parameters<typeof createShortcutTrainingState>[0]
  catalogSummary?: ShortcutCatalogSummary
  deps: ShortcutTrainingSessionDeps
  subscribeProgress?: (
    listener: (progress: TrainingProgress) => void,
  ) => () => void
  subscribeFullscreen?: (listener: () => void) => () => void
  createKeyboardLock?: (onChange: (acquired: boolean) => void) => KeyboardLock
}

const freeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

/** Owns training state and publishes plain immutable data for any UI. */
export const createTrainingApplication = ({
  bootstrap,
  catalogSummary = createShortcutCatalogSummary(),
  deps,
  subscribeProgress,
  subscribeFullscreen,
  createKeyboardLock,
}: TrainingApplicationOptions): TrainingApi => {
  const state = createShortcutTrainingState(structuredClone(bootstrap))
  const catalog = structuredClone(catalogSummary)
  const listeners = new Set<() => void>()
  const scheduled = new Set<{ cancel?: () => void }>()
  let disposed = false
  let mutationDepth = 0
  let connectionGeneration = 0
  let disconnect: (() => void) | undefined
  let keyboardLock: KeyboardLock | undefined
  let keyboardLockRequested = false

  const publish = () => {
    if (disposed) {
      return
    }
    const next = createSnapshot()
    const nextSignature = JSON.stringify(next)
    if (nextSignature === snapshotSignature) {
      return
    }
    snapshot = next
    snapshotSignature = nextSignature
    for (const listener of listeners) {
      listener()
    }
  }

  const update = (mutate: () => void) => {
    if (disposed) {
      return
    }
    mutationDepth += 1
    try {
      mutate()
    } finally {
      mutationDepth -= 1
      if (mutationDepth === 0) {
        publish()
      }
    }
  }

  const requestKeyboardLock = () => {
    if (!keyboardLock || keyboardLockRequested) {
      return
    }
    keyboardLockRequested = true
    state.isKeyboardLocked = false
    keyboardLock.request()
  }

  const releaseKeyboardLock = () => {
    keyboardLockRequested = false
    state.isKeyboardLocked = false
    keyboardLock?.release()
  }

  const session = createShortcutTrainingSession(state, catalog, {
    ...deps,
    confirmRestoreExcluded: deps.confirmRestoreExcluded ?? (() => false),
    searchShortcuts: ({ tool, categories }) => {
      const shortcuts =
        catalog.tools.find(({ name }) => name === tool)?.shortcuts ?? []
      return shortcuts.filter(
        (shortcut) =>
          categories.length === 0 || categories.includes(shortcut.category),
      )
    },
    toggleFullscreen: () => {
      if (disconnect && !deps.isFullscreenMode()) {
        requestKeyboardLock()
      }
      deps.toggleFullscreen()
    },
    scheduleRestartTyping: (callback) => {
      const task: { cancel?: () => void } = {}
      scheduled.add(task)
      const cancel = deps.scheduleRestartTyping(() => {
        if (!scheduled.delete(task) || disposed) {
          return
        }
        update(callback)
      })
      if (cancel) {
        task.cancel = cancel
      }
    },
  })

  const tokens = (words: string[]) =>
    words.map((value) => ({ value, isKey: Keyboard.isKey(value) }))

  const createSnapshot = (): TrainingSnapshot =>
    freeze({
      tool: state.tool,
      categories: [...state.categories],
      shortcut: {
        id: state.shortcut.id,
        app: state.shortcut.app,
        category: state.shortcut.category,
        action: state.shortcut.action,
        isAvailable: state.shortcut.isAvailable,
        needsFillInBlankMode: state.shortcut.needsFillInBlankMode,
      },
      pressedKeys: state.pressedKeyCombination.keys(),
      hasPressedSomeKey: state.pressedKeyCombination.hasPressedSomeKey(),
      correctKeyCombinations: state.shortcut.keyCombinations.map(
        (combination) => KeyCombination.extractKeys(combination),
      ),
      correctAnswerUsesKeycaps:
        state.shortcut.isAvailable &&
        !state.shortcut.needsFillInBlankMode &&
        !FUNCTION_KEY_DESCRIPTION_REGEXP.test(state.shortcut.keysDescription),
      correctDescriptionTokens: tokens(
        session.wordsOfDescriptionFilledByCorrectKeys(),
      ),
      pressedDescriptionTokens: tokens(
        session.wordsOfDescriptionFilledByPressedKeys(),
      ),
      isListeningKeyboardEvent: state.isListeningKeyboardEvent,
      isCorrectKeyPressed: state.isCorrectKeyPressed,
      isWrongKeyPressed: state.isWrongKeyPressed,
      isRemoveKeyPressed: state.isRemoveKeyPressed,
      isSelectToolsKeyPressed: state.isSelectToolsKeyPressed,
      isShowCorrectKeyPressed: state.isShowCorrectKeyPressed,
      isMarkedSelfAsCorrect: state.isMarkedSelfAsCorrect,
      isMarkedSelfAsWrong: state.isMarkedSelfAsWrong,
      isShakingKeyCombinationView: state.isShakingKeyCombinationView,
      isFullscreenMode: state.isFullscreenMode,
      isKeyboardLocked: state.isKeyboardLocked,
      needsFullscreenMode: session.needsFullscreenMode(),
      removedShortcutExists: session.removedShortcutExists(),
      isRemovedAll: session.isRemovedAll(),
      countsOfEachStatus: session.countsOfEachStatus(),
      tools: session.masteredRateOfEachTool().map((tool) => ({
        ...tool,
        categories: session.categoriesWithMasteredRate(tool.name),
      })),
    })

  let snapshot = createSnapshot()
  let snapshotSignature = JSON.stringify(snapshot)

  const connect = () => {
    if (disposed) {
      return () => undefined
    }
    if (disconnect) {
      return disconnect
    }
    const generation = ++connectionGeneration
    const cleanups: (() => void)[] = []
    const onConnectedUpdate = (mutate: () => void) => {
      if (connectionGeneration === generation) {
        update(mutate)
      }
    }
    const cleanup = () => {
      if (connectionGeneration !== generation) {
        return
      }
      connectionGeneration += 1
      disconnect = undefined
      for (const stop of cleanups) {
        stop()
      }
      if (disposed) {
        releaseKeyboardLock()
      } else {
        update(releaseKeyboardLock)
      }
      keyboardLock = undefined
    }
    disconnect = cleanup
    update(() => {
      keyboardLock = createKeyboardLock?.((acquired) => {
        onConnectedUpdate(() => {
          state.isKeyboardLocked = keyboardLockRequested && acquired
        })
      })
      if (subscribeProgress) {
        cleanups.push(
          subscribeProgress((progress) => {
            onConnectedUpdate(() => session.applyProgress(progress))
          }),
        )
      }
      if (subscribeFullscreen) {
        cleanups.push(
          subscribeFullscreen(() => {
            onConnectedUpdate(() => {
              session.onFullscreenchange()
              if (state.isFullscreenMode) {
                requestKeyboardLock()
              } else {
                releaseKeyboardLock()
              }
            })
          }),
        )
      }
      if (deps.isFullscreenMode() !== state.isFullscreenMode) {
        session.onFullscreenchange()
      }
      if (state.isFullscreenMode) {
        requestKeyboardLock()
      }
    })
    return cleanup
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      if (!disposed) {
        listeners.add(listener)
      }
      return () => {
        listeners.delete(listener)
      }
    },
    commands: Object.freeze({
      pressKey: (input) => update(() => session.keyDown({ ...input })),
      releaseKey: (key) => update(() => session.keyUp(key)),
      skip: () => update(session.skip),
      excludeCurrent: () => update(session.excludeCurrent),
      revealAnswer: () => update(session.revealAnswer),
      scoreSelf: (correct) => update(() => session.scoreSelf(correct)),
      openSelection: () => update(session.openSelection),
      closeSelection: () => update(session.exitSelectionOfToolAndCategories),
      selectToolAndCategories: (tool, categories) =>
        update(() => {
          session.selectToolAndCategories(tool, [...categories])
        }),
      restoreExcluded: () => update(session.restoreRemovedShortcuts),
      toggleFullscreen: () => update(session.toggleFullscreen),
    }),
    connect,
    dispose: () => {
      if (disposed) {
        return
      }
      disposed = true
      disconnect?.()
      listeners.clear()
      for (const task of scheduled) {
        task.cancel?.()
      }
      scheduled.clear()
    },
  }
}
