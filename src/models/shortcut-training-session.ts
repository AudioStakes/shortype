import { createEmptyShortcut } from '@/models/empty-shortcut'
import KeyCombination from '@/models/key-combination'
import KeyCombinations from '@/models/key-combinations'
import shortcutCatalog from '@/models/shortcut-catalog'
import { createShortcutTrainingSessionEffects } from '@/models/shortcut-training-session-effects'
import {
  getAvailableIdToWeightMap,
  getCountsOfEachStatus,
} from '@/models/shortcut-training-session-status'
import createShortcutTrainingSessionSummary, {
  type ShortcutCatalogSummary,
} from '@/models/shortcut-training-session-summary'
import type { KeyCombinable, Shortcut } from '@/types/interfaces'
import Keyboard from '@/utils/keyboard'
import sample from '@/utils/sample'
import toggleFullscreen from '@/utils/toggle-fullscreen'
import { weightedSampleKey } from '@/utils/weighted-sample'

export type ShortcutTrainingState = {
  tool: string
  categories: Set<string>
  shortcuts: Shortcut[]
  shortcut: Shortcut

  isListeningKeyboardEvent: boolean
  isCorrectKeyPressed: boolean
  isWrongKeyPressed: boolean
  isRemoveKeyPressed: boolean
  isSelectToolsKeyPressed: boolean
  isShowCorrectKeyPressed: boolean
  isMarkedSelfAsCorrect: boolean
  isMarkedSelfAsWrong: boolean
  isShakingKeyCombinationView: boolean
  isFullscreenMode: boolean
  isKeyboardLocked: boolean

  pressedKeyCombination: KeyCombination
  removedIdSet: Set<string>
  answeredHistoryMap: Map<string, boolean[]>
}

export type ShortcutTrainingSessionDeps = {
  isFullscreenMode: () => boolean
  sample: typeof sample
  weightedSampleKey: typeof weightedSampleKey
  // biome-ignore lint/suspicious/noConfusingVoidType: existing schedulers return void; cancellable adapters may return cleanup.
  scheduleRestartTyping: (callback: () => void) => void | (() => void)
  confirmRestoreExcluded?: () => boolean
  searchShortcuts?: (args: { tool: string; categories: string[] }) => Shortcut[]
  toggleFullscreen: () => void
  appendAnswer: (id: string, result: boolean) => void
  removeShortcut: (id: string) => void
  restoreAllShortcuts: () => void
  persistSelectedTool: (tool: string) => void
  persistSelectedCategories: (categories: string[]) => void
}

export const createShortcutTrainingState = ({
  tool,
  categories,
  shortcuts,
  shortcut,
  removedIds,
  answeredHistory,
  isFullscreenMode,
}: {
  tool: string
  categories: string[]
  shortcuts: Shortcut[]
  shortcut: Shortcut
  removedIds: Set<string>
  answeredHistory: Map<string, boolean[]>
  isFullscreenMode: boolean
}): ShortcutTrainingState => ({
  tool,
  categories: new Set(categories),
  shortcuts,
  shortcut,

  isListeningKeyboardEvent: true,
  isCorrectKeyPressed: false,
  isWrongKeyPressed: false,
  isRemoveKeyPressed: false,
  isSelectToolsKeyPressed: false,
  isShowCorrectKeyPressed: false,
  isMarkedSelfAsCorrect: false,
  isMarkedSelfAsWrong: false,
  isShakingKeyCombinationView: false,
  isFullscreenMode,
  isKeyboardLocked: false,

  pressedKeyCombination: new KeyCombination(),
  removedIdSet: new Set<string>(removedIds),
  answeredHistoryMap: new Map(
    [...answeredHistory].map(([id, history]) => [id, [...history]]),
  ),
})

const defaultSessionDeps: ShortcutTrainingSessionDeps = {
  isFullscreenMode: () => !!document.fullscreenElement,
  sample,
  weightedSampleKey,
  scheduleRestartTyping: (callback) => {
    setTimeout(callback, import.meta.env.MODE === 'test' ? 0 : 1000)
  },
  toggleFullscreen: () => {
    toggleFullscreen().catch(() => undefined)
  },
  appendAnswer: () => undefined,
  removeShortcut: () => undefined,
  restoreAllShortcuts: () => undefined,
  persistSelectedTool: () => undefined,
  persistSelectedCategories: () => undefined,
}

export const createShortcutTrainingSession = (
  state: ShortcutTrainingState,
  catalogSummary: ShortcutCatalogSummary,
  deps: ShortcutTrainingSessionDeps = defaultSessionDeps,
) => {
  let typingGeneration = 0
  let cachedShortcutId: string | undefined
  let cachedCorrectKeyCombinations: KeyCombinations | undefined

  const correctKeyCombinations = () => {
    if (
      cachedShortcutId !== state.shortcut.id ||
      !cachedCorrectKeyCombinations
    ) {
      cachedShortcutId = state.shortcut.id
      cachedCorrectKeyCombinations = new KeyCombinations(
        state.shortcut.keyCombinations.map(
          (keyCombination) => new KeyCombination(keyCombination),
        ),
      )
    }

    return cachedCorrectKeyCombinations
  }

  const shortcutIds = () => state.shortcuts.map((shortcut) => shortcut.id)

  const availableIds = () =>
    shortcutIds().filter((id) => !state.removedIdSet.has(id))

  const unansweredAvailableIds = () =>
    availableIds().filter((id) => !state.answeredHistoryMap.has(id))

  const availableIdToWeightMap = () => {
    return getAvailableIdToWeightMap({
      shortcuts: state.shortcuts,
      removedIds: state.removedIdSet,
      answeredHistory: state.answeredHistoryMap,
    })
  }

  const countsOfEachStatus = () => {
    return getCountsOfEachStatus({
      shortcuts: state.shortcuts,
      removedIds: state.removedIdSet,
      answeredHistory: state.answeredHistoryMap,
    })
  }

  const createSummary = () =>
    createShortcutTrainingSessionSummary(
      {
        shortcuts: state.shortcuts,
        removedIds: new Set(state.removedIdSet),
        answeredHistory: new Map(state.answeredHistoryMap),
      },
      catalogSummary,
    )

  const wordsOfDescriptionFilledByCorrectKeys = () =>
    Keyboard.splitByKeyDescription(state.shortcut.keysDescription).map(
      (word) => Keyboard.keyOfKeyDescription(word) ?? word,
    )

  const wordsOfDescriptionFilledByPressedKeys = () => {
    const pressedKeys = state.pressedKeyCombination.keys()

    return Keyboard.splitByKeyDescription(state.shortcut.keysDescription)
      .map((word) => Keyboard.keyOfKeyDescription(word) ?? word)
      .map((word) => {
        if (Keyboard.isKey(word) && !Keyboard.isUndetectableKey(word)) {
          return pressedKeys.shift() ?? ''
        }

        return word
      })
  }

  const canUseFullscreenShortcuts = () =>
    state.isFullscreenMode && state.isKeyboardLocked

  const needsFullscreenMode = () =>
    correctKeyCombinations().hasOnlyAvailableInFullscreen() &&
    !canUseFullscreenShortcuts()

  const removedShortcutExists = () => state.removedIdSet.size > 0
  const isRemovedAll = () =>
    state.shortcuts.every((shortcut) => state.removedIdSet.has(shortcut.id))

  const nextShortcut = (): Shortcut => {
    const unansweredAvailableIdList = unansweredAvailableIds()
    const unansweredAvailableIdSet = new Set(unansweredAvailableIdList)
    const shortcutByIdMap = new Map(
      state.shortcuts.map((shortcut) => [shortcut.id, shortcut] as const),
    )

    if (unansweredAvailableIdList.length === 0) {
      const nextId = deps.weightedSampleKey(availableIdToWeightMap())

      return (
        (nextId === undefined ? undefined : shortcutByIdMap.get(nextId)) ??
        state.shortcuts[0] ??
        createEmptyShortcut()
      )
    }

    const [onlyUnansweredId] = unansweredAvailableIdList
    if (
      unansweredAvailableIdList.length === 1 &&
      onlyUnansweredId !== undefined
    ) {
      return (
        shortcutByIdMap.get(onlyUnansweredId) ??
        state.shortcuts[0] ??
        createEmptyShortcut()
      )
    }

    const unansweredAvailableShortcuts = state.shortcuts
      .filter((shortcut) => unansweredAvailableIdSet.has(shortcut.id))
      .filter((shortcut) => shortcut.id !== state.shortcut.id)

    return (
      deps.sample(unansweredAvailableShortcuts) ??
      state.shortcuts[0] ??
      createEmptyShortcut()
    )
  }

  const resetTypingState = () => {
    typingGeneration += 1
    state.isListeningKeyboardEvent = true
    state.isShakingKeyCombinationView = false
    state.isRemoveKeyPressed = false
    state.isCorrectKeyPressed = false
    state.isWrongKeyPressed = false
    state.isSelectToolsKeyPressed = false
    state.isShowCorrectKeyPressed = false
    state.isMarkedSelfAsCorrect = false
    state.isMarkedSelfAsWrong = false
    state.pressedKeyCombination.reset()
  }

  const applyProgress = ({
    answeredHistory,
    removedIds,
  }: {
    answeredHistory: Map<string, boolean[]>
    removedIds: Set<string>
  }) => {
    const wasRemovedAll = isRemovedAll()
    state.answeredHistoryMap = new Map(
      [...answeredHistory].map(([id, history]) => [id, [...history]]),
    )
    state.removedIdSet = new Set(removedIds)

    if ((state.shortcut.id === '' || wasRemovedAll) && !isRemovedAll()) {
      const isSelectingTools = state.isSelectToolsKeyPressed
      state.shortcut = nextShortcut()
      resetTypingState()
      state.isSelectToolsKeyPressed = isSelectingTools
      state.isListeningKeyboardEvent = !isSelectingTools
    }
  }

  const effects = createShortcutTrainingSessionEffects(
    state,
    {
      ...deps,
      scheduleRestartTyping: (callback) => {
        const scheduledGeneration = typingGeneration
        deps.scheduleRestartTyping(() => {
          if (scheduledGeneration === typingGeneration) {
            callback()
          }
        })
      },
    },
    nextShortcut,
    resetTypingState,
  )

  const canInteract = () => !isRemovedAll() && state.isListeningKeyboardEvent

  const skip = () => {
    if (!canInteract()) {
      return
    }
    state.shortcut = nextShortcut()
    resetTypingState()
  }

  const excludeCurrent = () => {
    if (canInteract()) {
      effects.respondToRemoveKey()
    }
  }

  const openSelection = () => {
    if (canInteract()) {
      effects.respondToSelectToolsKey()
    }
  }

  const toggleFullscreen = () => {
    if (canInteract()) {
      effects.toggleFullscreen()
    }
  }

  const revealAnswer = () => {
    if (
      canInteract() &&
      !state.isShowCorrectKeyPressed &&
      (!state.shortcut.isAvailable || needsFullscreenMode())
    ) {
      effects.respondToShowCorrectKey()
    }
  }

  const scoreSelf = (correct: boolean) => {
    if (!canInteract() || !state.isShowCorrectKeyPressed) {
      return
    }
    if (correct) {
      effects.respondToMarkSelfAsCorrectKey()
    } else {
      effects.respondToMarkSelfAsWrongKey()
    }
  }

  const judge = () => {
    if (!state.pressedKeyCombination.hasPressedSomeKey()) {
      return
    }
    const currentCorrectKeyCombinations = correctKeyCombinations()
    const isFullscreenOnlyShortcut =
      currentCorrectKeyCombinations.hasOnlyAvailableInFullscreen() &&
      !canUseFullscreenShortcuts()

    if (
      state.pressedKeyCombination.isModifierKey() &&
      !currentCorrectKeyCombinations.hasOnlyModifierKeys()
    ) {
      return
    }

    if (
      state.pressedKeyCombination.isOnlyEnterKey() &&
      !currentCorrectKeyCombinations.hasOnlyEnterKey()
    ) {
      skip()
      return
    }

    if (state.pressedKeyCombination.isRemoveKey()) {
      excludeCurrent()
      return
    }

    if (state.pressedKeyCombination.isSelectToolsKey()) {
      openSelection()
      return
    }

    if (state.pressedKeyCombination.isToggleFullscreenKey()) {
      toggleFullscreen()
      return
    }

    if (
      state.shortcut.isAvailable &&
      !isFullscreenOnlyShortcut &&
      !state.isShowCorrectKeyPressed
    ) {
      const matchedCombination = currentCorrectKeyCombinations.find(
        state.pressedKeyCombination,
      )
      if (matchedCombination) {
        if (
          canUseFullscreenShortcuts() ||
          !matchedCombination.isOnlyAvailableInFullscreen()
        ) {
          effects.respondToCorrectKey()
        }
      } else if (
        !state.isWrongKeyPressed &&
        !state.pressedKeyCombination.isModifierKey()
      ) {
        effects.respondToWrongKey()
      }
    } else {
      if (
        !state.isShowCorrectKeyPressed &&
        state.pressedKeyCombination.isShowCorrectKey()
      ) {
        revealAnswer()
      } else if (
        state.isShowCorrectKeyPressed &&
        state.pressedKeyCombination.isMarkedSelfAsCorrectKey()
      ) {
        scoreSelf(true)
      } else if (
        state.isShowCorrectKeyPressed &&
        state.pressedKeyCombination.isMarkedSelfAsWrongKey()
      ) {
        scoreSelf(false)
      }
    }
  }

  const keyDown = (keyCombinable: KeyCombinable) => {
    if (isRemovedAll() || !state.isListeningKeyboardEvent) {
      return
    }

    if (
      keyCombinable.key === 'Tab' &&
      !state.shortcut.keyCombinations.some(
        (combination) =>
          combination.key === 'Tab' &&
          combination.altKey === keyCombinable.altKey &&
          combination.ctrlKey === keyCombinable.ctrlKey &&
          combination.metaKey === keyCombinable.metaKey &&
          combination.shiftKey === keyCombinable.shiftKey,
      )
    ) {
      return
    }

    state.pressedKeyCombination.keyDown({ ...keyCombinable })
    judge()
  }

  const keyUp = (key: string) => {
    if (isRemovedAll() || !state.isListeningKeyboardEvent) {
      return
    }

    state.pressedKeyCombination.keyUp(key)
  }

  const restoreRemovedShortcuts = () => {
    effects.restoreRemovedShortcuts()
  }

  const selectToolAndCategories = (tool: string, categories: string[]) => {
    effects.selectToolAndCategories(tool, categories)

    state.shortcuts = (deps.searchShortcuts ?? shortcutCatalog.searchShortcuts)(
      {
        tool,
        categories,
      },
    )

    state.shortcut =
      state.shortcuts.find(
        (shortcut) => !state.removedIdSet.has(shortcut.id),
      ) ??
      state.shortcuts[0] ??
      createEmptyShortcut()

    exitSelectionOfToolAndCategories()
  }

  const exitSelectionOfToolAndCategories = () => {
    resetTypingState()
    state.isListeningKeyboardEvent = true
  }

  const onFullscreenchange = () => {
    state.isFullscreenMode = deps.isFullscreenMode()
    state.pressedKeyCombination.reset()
  }

  const masteredRateOfEachTool = () => createSummary().masteredRateOfEachTool()
  const categoriesWithMasteredRate = (tool: string) =>
    createSummary().categoriesWithMasteredRate(tool)

  return {
    correctKeyCombinations,
    availableIds,
    unansweredAvailableIds,
    availableIdToWeightMap,
    countsOfEachStatus,
    masteredRateOfEachTool,
    categoriesWithMasteredRate,
    wordsOfDescriptionFilledByCorrectKeys,
    wordsOfDescriptionFilledByPressedKeys,
    needsFullscreenMode,
    removedShortcutExists,
    isRemovedAll,
    keyDown,
    keyUp,
    judge,
    skip,
    excludeCurrent,
    openSelection,
    toggleFullscreen,
    revealAnswer,
    scoreSelf,
    restoreRemovedShortcuts,
    selectToolAndCategories,
    exitSelectionOfToolAndCategories,
    onFullscreenchange,
    applyProgress,
  }
}
