import { expect, test, vi } from 'vitest'

import type { TrainingKeyInput } from '@/application/training-api'
import { createTrainingApplication } from '@/application/training-application'
import type { Shortcut } from '@/types/interfaces'

import { shortcutFixture } from './shortcut-fixture'

type ApplicationOptions = Parameters<typeof createTrainingApplication>[0]
type Progress = Parameters<
  NonNullable<ApplicationOptions['subscribeProgress']>
>[0] extends (progress: infer Value) => void
  ? Value
  : never

const key = (
  value: string | null | undefined,
  flags: Partial<TrainingKeyInput> = {},
): TrainingKeyInput => ({
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  key: value,
  ...flags,
})

const makeHarness = ({
  shortcuts = [
    shortcutFixture('first'),
    shortcutFixture('second', {
      action: 'Switch to the last tab',
      keysDescription: '⌘+9',
      keyCombinations: [key('9', { metaKey: true })],
    }),
  ],
  removedIds = new Set<string>(),
  answeredHistory = new Map<string, boolean[]>(),
  syncWrites = false,
}: {
  shortcuts?: Shortcut[]
  removedIds?: Set<string>
  answeredHistory?: Map<string, boolean[]>
  syncWrites?: boolean
} = {}) => {
  const first = shortcuts[0]
  if (!first) {
    throw new Error('The fixture needs at least one question')
  }
  const progress: Progress = {
    answeredHistory: new Map(answeredHistory),
    removedIds: new Set(removedIds),
  }
  const progressListeners: Array<(value: Progress) => void> = []
  const fullscreenListeners: Array<() => void> = []
  const lockListeners: Array<(acquired: boolean) => void> = []
  const scheduled: Array<{ callback: () => void; cancel: () => void }> = []
  const unsubscribeProgress = vi.fn()
  const unsubscribeFullscreen = vi.fn()
  const lock = { request: vi.fn(), release: vi.fn() }
  let fullscreen = false
  const emitProgress = () => {
    for (const listener of progressListeners) {
      listener(progress)
    }
  }
  const deps = {
    isFullscreenMode: () => fullscreen,
    sample: <T>(items: T[]) => items[0],
    weightedSampleKey: (weights: Map<string, number>) =>
      weights.keys().next().value,
    scheduleRestartTyping: vi.fn((callback: () => void) => {
      const cancel = vi.fn()
      scheduled.push({ callback, cancel })
      return cancel
    }),
    toggleFullscreen: vi.fn(),
    appendAnswer: vi.fn((id: string, correct: boolean) => {
      progress.answeredHistory.set(id, [correct])
      if (syncWrites) {
        emitProgress()
      }
    }),
    removeShortcut: vi.fn((id: string) => {
      progress.removedIds.add(id)
      if (syncWrites) {
        emitProgress()
      }
    }),
    restoreAllShortcuts: vi.fn(() => {
      progress.removedIds.clear()
      if (syncWrites) {
        emitProgress()
      }
    }),
    persistSelectedTool: vi.fn(),
    persistSelectedCategories: vi.fn(),
    confirmRestoreExcluded: vi.fn(() => true),
  }
  const bootstrap = {
    tool: first.app,
    categories: [first.category],
    shortcuts,
    shortcut: first,
    removedIds,
    answeredHistory,
    isFullscreenMode: false,
  }
  const catalogSummary = {
    tools: [
      {
        name: first.app,
        shortcuts,
        categories: [{ name: first.category, shortcuts }],
      },
    ],
  }
  const api = createTrainingApplication({
    bootstrap,
    catalogSummary,
    deps,
    subscribeProgress: (listener) => {
      progressListeners.push(listener)
      return unsubscribeProgress
    },
    subscribeFullscreen: (listener) => {
      fullscreenListeners.push(listener)
      return unsubscribeFullscreen
    },
    createKeyboardLock: (onChange) => {
      lockListeners.push(onChange)
      return lock
    },
  })
  return {
    api,
    bootstrap,
    catalogSummary,
    deps,
    lock,
    progress,
    emitProgress,
    progressListeners,
    fullscreenListeners,
    lockListeners,
    scheduled,
    unsubscribeProgress,
    unsubscribeFullscreen,
    setFullscreen: (value: boolean) => {
      fullscreen = value
      for (const listener of fullscreenListeners) {
        listener()
      }
    },
    restart: () => {
      const next = scheduled.shift()
      if (!next) {
        throw new Error('Missing scheduled question transition')
      }
      next.callback()
    },
  }
}

test('runs a complete answer flow without browser globals and persists the result once', () => {
  for (const name of ['window', 'document', 'navigator', 'localStorage']) {
    vi.stubGlobal(name, undefined)
  }
  const { api, deps, restart } = makeHarness()
  expect(api.getSnapshot().shortcut.action).toBe('Action first')
  api.commands.pressKey(key('m', { metaKey: true }))
  expect(api.getSnapshot()).toMatchObject({
    isCorrectKeyPressed: true,
    isListeningKeyboardEvent: false,
    pressedKeys: ['Meta', 'm'],
  })
  api.commands.pressKey(key('m', { metaKey: true }))
  api.commands.excludeCurrent()
  expect(deps.appendAnswer.mock.calls).toEqual([['first', true]])
  expect(deps.removeShortcut).not.toHaveBeenCalled()
  restart()
  expect(api.getSnapshot()).toMatchObject({
    shortcut: { id: 'second' },
    isCorrectKeyPressed: false,
    isListeningKeyboardEvent: true,
    pressedKeys: [],
  })
  api.dispose()
})

test('a wrong answer can be corrected without recording a second result', () => {
  const { api, deps, restart } = makeHarness()
  api.commands.pressKey(key('x'))
  expect(api.getSnapshot()).toMatchObject({
    isWrongKeyPressed: true,
    isShakingKeyCombinationView: true,
    isListeningKeyboardEvent: false,
  })
  restart()
  expect(api.getSnapshot()).toMatchObject({
    shortcut: { id: 'first' },
    isWrongKeyPressed: true,
    isShakingKeyCombinationView: false,
    pressedKeys: [],
  })
  api.commands.pressKey(key('m', { metaKey: true }))
  expect(api.getSnapshot().isCorrectKeyPressed).toBe(true)
  expect(deps.appendAnswer.mock.calls).toEqual([['first', false]])
  restart()
  expect(api.getSnapshot().shortcut.id).toBe('second')
})

test('semantic skip and exclude commands work without keyboard-event-shaped arguments', () => {
  const { api, deps, restart } = makeHarness()
  api.commands.skip()
  expect(api.getSnapshot().shortcut.id).toBe('second')
  expect(deps.appendAnswer).not.toHaveBeenCalled()
  api.commands.excludeCurrent()
  expect(api.getSnapshot()).toMatchObject({
    isRemoveKeyPressed: true,
    removedShortcutExists: true,
    isListeningKeyboardEvent: false,
  })
  expect(deps.removeShortcut.mock.calls).toEqual([['second']])
  restart()
  expect(api.getSnapshot().shortcut.id).toBe('first')
  api.commands.toggleFullscreen()
  expect(deps.toggleFullscreen).toHaveBeenCalledOnce()
})

test.each([
  true,
  false,
])('reveal and self-score %s use semantic commands and pause duplicate scoring', (correct) => {
  const { api, deps, restart } = makeHarness({
    shortcuts: [shortcutFixture('manual', { isAvailable: false })],
  })
  api.commands.scoreSelf(correct)
  expect(deps.appendAnswer).not.toHaveBeenCalled()
  api.commands.revealAnswer()
  expect(api.getSnapshot().isShowCorrectKeyPressed).toBe(true)
  api.commands.scoreSelf(correct)
  api.commands.scoreSelf(correct)
  expect(deps.appendAnswer.mock.calls).toEqual([['manual', correct]])
  expect(api.getSnapshot()).toMatchObject({
    isListeningKeyboardEvent: false,
    isMarkedSelfAsCorrect: correct,
    isMarkedSelfAsWrong: !correct,
  })
  restart()
  expect(api.getSnapshot().isShowCorrectKeyPressed).toBe(false)
})

test('selection can be canceled or committed and persists a detached category list', () => {
  const { api, bootstrap, catalogSummary, deps } = makeHarness()
  api.commands.openSelection()
  expect(api.getSnapshot()).toMatchObject({
    isSelectToolsKeyPressed: true,
    isListeningKeyboardEvent: false,
  })
  api.commands.pressKey(key('x'))
  api.commands.closeSelection()
  expect(api.getSnapshot()).toMatchObject({
    shortcut: { id: 'first' },
    isSelectToolsKeyPressed: false,
    isListeningKeyboardEvent: true,
  })
  expect(deps.persistSelectedTool).not.toHaveBeenCalled()
  const categories = ['Tabs']
  api.commands.openSelection()
  api.commands.selectToolAndCategories('Google Chrome', categories)
  categories.push('Later change')
  bootstrap.categories.push('Bootstrap change')
  catalogSummary.tools[0]?.categories.push({
    name: 'Catalog change',
    shortcuts: [],
  })
  expect(api.getSnapshot().categories).toEqual(['Tabs'])
  expect(api.getSnapshot().tools[0]?.categories).toEqual([
    { name: 'Tabs', masteredRate: 0 },
  ])
  expect(deps.persistSelectedTool.mock.calls).toEqual([['Google Chrome']])
  expect(deps.persistSelectedCategories.mock.calls).toEqual([[['Tabs']]])
})

test('restore respects a canceled confirmation and restores all excluded questions when confirmed', () => {
  const { api, deps } = makeHarness({
    removedIds: new Set(['first', 'second']),
  })
  expect(api.getSnapshot().isRemovedAll).toBe(true)
  deps.confirmRestoreExcluded.mockReturnValueOnce(false)
  api.commands.restoreExcluded()
  expect(api.getSnapshot().isRemovedAll).toBe(true)
  expect(deps.restoreAllShortcuts).not.toHaveBeenCalled()
  api.commands.restoreExcluded()
  expect(deps.restoreAllShortcuts).toHaveBeenCalledOnce()
  expect(api.getSnapshot()).toMatchObject({
    shortcut: { id: 'first' },
    isRemovedAll: false,
    removedShortcutExists: false,
    isListeningKeyboardEvent: true,
  })
})

test('snapshots retain stable identity until publication and freeze nested public values', () => {
  const { api, bootstrap, catalogSummary } = makeHarness()
  const snapshot = api.getSnapshot()
  expect(api.getSnapshot()).toBe(snapshot)
  for (const value of [
    snapshot,
    snapshot.shortcut,
    snapshot.categories,
    snapshot.pressedKeys,
    snapshot.correctKeyCombinations,
    ...snapshot.correctKeyCombinations,
    snapshot.correctDescriptionTokens,
    ...snapshot.correctDescriptionTokens,
    snapshot.pressedDescriptionTokens,
    ...snapshot.pressedDescriptionTokens,
    snapshot.countsOfEachStatus,
    ...Object.values(snapshot.countsOfEachStatus),
    snapshot.tools,
    ...snapshot.tools,
    ...snapshot.tools.flatMap((tool) => [tool.categories, ...tool.categories]),
  ]) {
    expect(Object.isFrozen(value)).toBe(true)
  }
  expect(Reflect.set(snapshot.shortcut, 'action', 'Changed')).toBe(false)
  expect(Reflect.set(snapshot.categories, '0', 'Changed')).toBe(false)
  expect(
    Reflect.set(snapshot.correctKeyCombinations[0] ?? [], '0', 'Changed'),
  ).toBe(false)
  bootstrap.shortcut.action = 'Caller mutation'
  bootstrap.shortcut.keyCombinations[0] = key('q')
  const firstTool = catalogSummary.tools[0]
  if (firstTool) {
    firstTool.name = 'Caller mutation'
  }
  api.commands.pressKey(key('Meta', { metaKey: true }))
  expect(api.getSnapshot()).not.toBe(snapshot)
  expect(api.getSnapshot().shortcut.action).toBe('Action first')
  expect(api.getSnapshot().correctKeyCombinations).toEqual([['Meta', 'm']])
  expect(snapshot.pressedKeys).toEqual([])
  expect(api.getSnapshot().pressedKeys).toEqual(['Meta'])
})

test('key release never mutates the caller input and ignores Tab used for focus navigation', () => {
  const { api, deps } = makeHarness()
  const input = key('Meta', { metaKey: true })
  api.commands.pressKey(input)
  api.commands.releaseKey('Meta')
  expect(input).toEqual(key('Meta', { metaKey: true }))
  expect(api.getSnapshot().pressedKeys).toEqual([])
  expect(api.getSnapshot().hasPressedSomeKey).toBe(true)
  const beforeTab = api.getSnapshot()
  api.commands.pressKey(key('Tab'))
  expect(api.getSnapshot()).toBe(beforeTab)
  expect(api.getSnapshot().isWrongKeyPressed).toBe(false)
  expect(deps.appendAnswer).not.toHaveBeenCalled()
})

test('answering and excluding leave bootstrap progress collections untouched', () => {
  const history = [false]
  const answeredHistory = new Map([['first', history]])
  const removedIds = new Set(['second'])
  const { api, restart } = makeHarness({ answeredHistory, removedIds })
  api.commands.pressKey(key('m', { metaKey: true }))
  restart()
  api.commands.excludeCurrent()
  expect(api.getSnapshot().isRemovedAll).toBe(true)
  expect(removedIds).toEqual(new Set(['second']))
  expect(answeredHistory).toEqual(new Map([['first', [false]]]))
  expect(answeredHistory.get('first')).toBe(history)
})

test('Tab is an answer only when its modifiers match the requested shortcut', () => {
  const { api, deps } = makeHarness({
    shortcuts: [
      shortcutFixture('tab', {
        keysDescription: 'Tab',
        keyCombinations: [key('Tab')],
      }),
    ],
  })
  const beforeNavigation = api.getSnapshot()
  api.commands.pressKey(key('Tab', { shiftKey: true }))
  expect(api.getSnapshot()).toBe(beforeNavigation)
  expect(deps.appendAnswer).not.toHaveBeenCalled()
  api.commands.pressKey(key('Tab'))
  expect(api.getSnapshot().isCorrectKeyPressed).toBe(true)
  expect(deps.appendAnswer.mock.calls).toEqual([['tab', true]])
})

test('one coherent snapshot is published when a command synchronously triggers progress storage callbacks', () => {
  const { api, deps } = makeHarness({ syncWrites: true })
  api.connect()
  const observed: ReturnType<typeof api.getSnapshot>[] = []
  const unsubscribe = api.subscribe(() => observed.push(api.getSnapshot()))
  api.commands.pressKey(key('m', { metaKey: true }))
  expect(deps.appendAnswer).toHaveBeenCalledOnce()
  expect(observed).toHaveLength(1)
  expect(observed[0]).toMatchObject({
    isCorrectKeyPressed: true,
    isListeningKeyboardEvent: false,
    countsOfEachStatus: { mastered: { included: 1 } },
  })
  unsubscribe()
  api.commands.closeSelection()
  expect(observed).toHaveLength(1)
})

test('external progress is copied and refreshes tool totals and restores an exhausted session', () => {
  const { api, progress, emitProgress } = makeHarness({
    removedIds: new Set(['first', 'second']),
  })
  api.connect()
  progress.removedIds.clear()
  progress.answeredHistory.set('second', [true, true])
  emitProgress()
  expect(api.getSnapshot()).toMatchObject({
    isRemovedAll: false,
    shortcut: { id: 'first' },
    countsOfEachStatus: { mastered: { included: 1 } },
    tools: [{ masteredRate: 50, categories: [{ masteredRate: 50 }] }],
  })
  progress.answeredHistory.get('second')?.push(false)
  progress.removedIds.add('first')
  api.commands.pressKey(key('Meta', { metaKey: true }))
  expect(api.getSnapshot().countsOfEachStatus.mastered.included).toBe(1)
  expect(api.getSnapshot().removedShortcutExists).toBe(false)
})

test('fullscreen and keyboard-lock capability changes drive the same public snapshot', () => {
  const { api, lock, lockListeners, setFullscreen } = makeHarness({
    shortcuts: [
      shortcutFixture('fullscreen', {
        keysDescription: '⌘+n',
        keyCombinations: [key('n', { metaKey: true })],
      }),
    ],
  })
  api.connect()
  expect(api.getSnapshot().needsFullscreenMode).toBe(true)
  setFullscreen(true)
  expect(lock.request).toHaveBeenCalled()
  expect(api.getSnapshot()).toMatchObject({
    isFullscreenMode: true,
    isKeyboardLocked: false,
    needsFullscreenMode: true,
  })
  lockListeners[0]?.(true)
  expect(api.getSnapshot().needsFullscreenMode).toBe(false)
  setFullscreen(false)
  expect(lock.release).toHaveBeenCalled()
  expect(api.getSnapshot().needsFullscreenMode).toBe(true)
})

test('connecting in fullscreen reconciles capabilities once and stale cleanup cannot disconnect a new connection', () => {
  const harness = makeHarness()
  harness.setFullscreen(true)
  const disconnect = harness.api.connect()
  expect(harness.api.connect()).toBe(disconnect)
  expect(harness.api.getSnapshot().isFullscreenMode).toBe(true)
  expect(harness.lock.request).toHaveBeenCalledOnce()
  harness.setFullscreen(true)
  harness.api.commands.toggleFullscreen()
  expect(harness.lock.request).toHaveBeenCalledOnce()
  disconnect()
  const nextDisconnect = harness.api.connect()
  disconnect()
  expect(harness.unsubscribeProgress).toHaveBeenCalledOnce()
  nextDisconnect()
  expect(harness.unsubscribeProgress).toHaveBeenCalledTimes(2)
})

test('requesting fullscreen starts keyboard lock while a connection is active', () => {
  const harness = makeHarness()
  harness.api.connect()
  harness.api.commands.toggleFullscreen()
  expect(harness.lock.request).toHaveBeenCalledOnce()
  expect(harness.deps.toggleFullscreen).toHaveBeenCalledOnce()
  harness.lockListeners[0]?.(false)
  expect(harness.api.getSnapshot().isKeyboardLocked).toBe(false)
  harness.api.dispose()
})

test('the default catalog and optional runtime integrations work without browser capabilities', () => {
  const harness = makeHarness({ removedIds: new Set(['first', 'second']) })
  let scheduled: (() => void) | undefined
  const deps: ApplicationOptions['deps'] = {
    isFullscreenMode: () => true,
    sample: harness.deps.sample,
    weightedSampleKey: harness.deps.weightedSampleKey,
    scheduleRestartTyping: (callback) => {
      scheduled = callback
    },
    toggleFullscreen: harness.deps.toggleFullscreen,
    appendAnswer: harness.deps.appendAnswer,
    removeShortcut: harness.deps.removeShortcut,
    restoreAllShortcuts: harness.deps.restoreAllShortcuts,
    persistSelectedTool: harness.deps.persistSelectedTool,
    persistSelectedCategories: harness.deps.persistSelectedCategories,
  }
  const api = createTrainingApplication({ bootstrap: harness.bootstrap, deps })
  const disconnect = api.connect()
  expect(
    api.getSnapshot().tools.some((tool) => tool.name === 'Google Chrome'),
  ).toBe(true)
  expect(api.getSnapshot().isKeyboardLocked).toBe(false)
  api.commands.restoreExcluded()
  expect(harness.deps.restoreAllShortcuts).not.toHaveBeenCalled()
  api.commands.selectToolAndCategories('Google Chrome', ['Tabs'])
  expect(api.getSnapshot().isRemovedAll).toBe(true)
  disconnect()
  const secondApi = createTrainingApplication({
    bootstrap: {
      ...harness.bootstrap,
      removedIds: new Set(),
    },
    deps,
    catalogSummary: harness.catalogSummary,
  })
  secondApi.commands.pressKey(key('m', { metaKey: true }))
  expect(secondApi.getSnapshot().isCorrectKeyPressed).toBe(true)
  scheduled?.()
  expect(secondApi.getSnapshot().shortcut.id).toBe('second')
  secondApi.dispose()
  api.dispose()
})

test('selection is resolved against the owned catalog for all, mismatched, and missing categories', () => {
  const { api } = makeHarness()
  api.commands.selectToolAndCategories('Google Chrome', [])
  expect(api.getSnapshot().shortcut.id).toBe('first')
  api.commands.selectToolAndCategories('Google Chrome', ['Missing category'])
  expect(api.getSnapshot().isRemovedAll).toBe(true)
  expect(api.getSnapshot().shortcut.id).toBe('')
  api.commands.selectToolAndCategories('Unknown tool', [])
  expect(api.getSnapshot()).toMatchObject({
    tool: 'Unknown tool',
    isRemovedAll: true,
    shortcut: { id: '' },
  })
})

test('description snapshots support fill-in-the-blank and function-key answers', () => {
  const fillInBlank = makeHarness({
    shortcuts: [
      shortcutFixture('blank', {
        needsFillInBlankMode: true,
      }),
    ],
  })
  expect(fillInBlank.api.getSnapshot().correctAnswerUsesKeycaps).toBe(false)
  const functionKey = makeHarness({
    shortcuts: [
      shortcutFixture('function', {
        keysDescription: 'Fn+F1',
        keyCombinations: [key('F1')],
      }),
    ],
  })
  expect(functionKey.api.getSnapshot().correctAnswerUsesKeycaps).toBe(false)
})

test('disconnect and final disposal guard captured callbacks and cancel pending feedback', () => {
  const harness = makeHarness()
  const { api, progressListeners, fullscreenListeners, lockListeners } = harness
  const listener = vi.fn()
  api.subscribe(listener)
  const disconnect = api.connect()
  disconnect()
  disconnect()
  expect(harness.unsubscribeProgress).toHaveBeenCalledOnce()
  expect(harness.unsubscribeFullscreen).toHaveBeenCalledOnce()
  const disconnected = api.getSnapshot()
  progressListeners[0]?.({
    answeredHistory: new Map(),
    removedIds: new Set(['first', 'second']),
  })
  fullscreenListeners[0]?.()
  lockListeners[0]?.(true)
  expect(api.getSnapshot()).toBe(disconnected)
  api.connect()
  api.commands.pressKey(key('m', { metaKey: true }))
  const pending = harness.scheduled[0]
  const disposed = api.getSnapshot()
  api.dispose()
  api.dispose()
  expect(pending?.cancel).toHaveBeenCalledOnce()
  expect(harness.unsubscribeProgress).toHaveBeenCalledTimes(2)
  expect(harness.unsubscribeFullscreen).toHaveBeenCalledTimes(2)
  const callsAtDisposal = listener.mock.calls.length
  pending?.callback()
  progressListeners[1]?.({
    answeredHistory: new Map(),
    removedIds: new Set(['first', 'second']),
  })
  fullscreenListeners[1]?.()
  lockListeners[1]?.(true)
  api.commands.skip()
  api.commands.excludeCurrent()
  api.commands.revealAnswer()
  api.commands.scoreSelf(true)
  api.commands.openSelection()
  api.commands.closeSelection()
  api.commands.selectToolAndCategories('Other', [])
  api.commands.restoreExcluded()
  api.commands.toggleFullscreen()
  api.commands.pressKey(key('x'))
  api.commands.releaseKey('Meta')
  api.connect()()
  api.subscribe(listener)()
  expect(api.getSnapshot()).toBe(disposed)
  expect(listener).toHaveBeenCalledTimes(callsAtDisposal)
})
