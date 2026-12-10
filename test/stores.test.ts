import { expect, test, vi } from 'vitest'
import { createBrowserTrainingApi } from '@/browser/training-api'
import {
  ANSWERED_HISTORY_KEY,
  REMOVED_IDS_KEY,
  SCHEMA_VERSION_KEY,
} from '@/constants/local-storage-keys'
import { createGameSessionStoragePersistence } from '@/stores/game-session-storage'
import createModalStore from '@/stores/modal'
import { shortcutFixture } from './shortcut-fixture'

test('modal actions update one flag and notify once per transition', () => {
  const onChange = vi.fn()
  const store = createModalStore(onChange)
  expect(store.modalState).toEqual({
    isAboutModalVisible: false,
    isPrivacyModalVisible: false,
    isToolsAndCategoriesModalVisible: false,
  })
  for (const [show, hide, flag] of [
    ['showAboutModal', 'hideAboutModal', 'isAboutModalVisible'],
    ['showPrivacyModal', 'hidePrivacyModal', 'isPrivacyModalVisible'],
    [
      'showToolsAndCategoriesModal',
      'hideToolsAndCategoriesModal',
      'isToolsAndCategoriesModalVisible',
    ],
  ] as const) {
    store[show]()
    expect(store.modalState[flag]).toBe(true)
    store[hide]()
    expect(store.modalState[flag]).toBe(false)
  }
  expect(onChange).toHaveBeenCalledTimes(6)
  const standalone = createModalStore()
  standalone.showAboutModal()
  expect(standalone.modalState.isAboutModalVisible).toBe(true)
})

test('browser API exposes presentation summaries and publishes actions and restarts', async () => {
  vi.useFakeTimers()
  try {
    const onChange = vi.fn()
    const store = createBrowserTrainingApi([shortcutFixture('one')])
    store.subscribe(onChange)
    expect(store.getSnapshot().removedShortcutExists).toBe(false)
    expect(store.getSnapshot().isRemovedAll).toBe(false)
    expect(
      store.getSnapshot().correctDescriptionTokens.map((token) => token.value),
    ).toEqual(['Meta', '+', 'm'])
    expect(
      store.getSnapshot().pressedDescriptionTokens.map((token) => token.value),
    ).toEqual(['', '+', ''])
    expect(store.getSnapshot().needsFullscreenMode).toBe(false)
    expect(store.getSnapshot().countsOfEachStatus.unanswered.included).toBe(1)
    expect(store.getSnapshot().tools.length).toBeGreaterThan(0)
    expect(store.getSnapshot().tools[0]?.categories.length).toBeGreaterThan(0)
    store.commands.pressKey({
      altKey: false,
      ctrlKey: false,
      metaKey: true,
      shiftKey: false,
      key: 'm',
    })
    expect(onChange).toHaveBeenCalledOnce()
    await vi.runOnlyPendingTimersAsync()
    expect(onChange).toHaveBeenCalledTimes(2)
    const standalone = createBrowserTrainingApi([])
    expect(standalone.getSnapshot().isRemovedAll).toBe(true)
    standalone.dispose()
    store.dispose()
  } finally {
    vi.useRealTimers()
  }
})

test('production browser API notifies only after the full feedback delay', async () => {
  vi.stubEnv('MODE', 'production')
  vi.useFakeTimers()
  try {
    const onChange = vi.fn()
    const store = createBrowserTrainingApi([shortcutFixture('delayed')])
    store.subscribe(onChange)
    store.commands.pressKey({
      altKey: false,
      ctrlKey: false,
      metaKey: true,
      shiftKey: false,
      key: 'm',
    })
    await vi.advanceTimersByTimeAsync(999)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().isListeningKeyboardEvent).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(store.getSnapshot().isListeningKeyboardEvent).toBe(true)
    store.dispose()
  } finally {
    vi.useRealTimers()
  }
})

test('progress subscriptions notify same-page APIs and stop updating after cleanup', () => {
  const onChange = vi.fn()
  const store = createBrowserTrainingApi([shortcutFixture('shared')])
  store.subscribe(onChange)
  const stopSync = store.connect()
  const persistence = createGameSessionStoragePersistence()
  onChange.mockClear()

  try {
    persistence.appendAnswer('shared', true)

    expect(store.getSnapshot().countsOfEachStatus.mastered.included).toBe(1)
    expect(onChange).toHaveBeenCalled()
  } finally {
    stopSync()
  }
  onChange.mockClear()
  persistence.appendAnswer('shared', false)

  expect(store.getSnapshot().countsOfEachStatus.mastered.included).toBe(1)
  expect(onChange).not.toHaveBeenCalled()
  store.dispose()
})

test('a subscribed game records its own answer once while keeping immediate feedback', async () => {
  vi.useFakeTimers()
  const store = createBrowserTrainingApi([shortcutFixture('own')])
  const stopSync = store.connect()

  try {
    store.commands.pressKey({
      altKey: false,
      ctrlKey: false,
      metaKey: true,
      shiftKey: false,
      key: 'm',
    })

    expect(store.getSnapshot().isCorrectKeyPressed).toBe(true)
    expect(store.getSnapshot().countsOfEachStatus.mastered.included).toBe(1)
    expect(
      JSON.parse(localStorage.getItem(ANSWERED_HISTORY_KEY) ?? '{}'),
    ).toEqual({
      own: [true],
    })

    await vi.runOnlyPendingTimersAsync()
    expect(
      JSON.parse(localStorage.getItem(ANSWERED_HISTORY_KEY) ?? '{}'),
    ).toEqual({ own: [true] })
  } finally {
    stopSync()
    store.dispose()
    vi.useRealTimers()
  }
})

test('storage events refresh game summaries, exclusions, and restored questions', () => {
  const first = shortcutFixture('first')
  const second = shortcutFixture('second')
  const onChange = vi.fn()
  const store = createBrowserTrainingApi([first, second])
  store.subscribe(onChange)
  const stopSync = store.connect()

  try {
    onChange.mockClear()
    localStorage.setItem(SCHEMA_VERSION_KEY, '0')
    localStorage.setItem(
      ANSWERED_HISTORY_KEY,
      JSON.stringify({ second: [true] }),
    )
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: ANSWERED_HISTORY_KEY,
        storageArea: null,
      }),
    )

    expect(store.getSnapshot().countsOfEachStatus.mastered.included).toBe(1)
    expect(onChange).toHaveBeenCalled()

    localStorage.setItem(REMOVED_IDS_KEY, JSON.stringify(['first']))
    window.dispatchEvent(
      new StorageEvent('storage', { key: REMOVED_IDS_KEY, storageArea: null }),
    )
    expect(store.getSnapshot().shortcut.id).toBe(first.id)
    expect(store.getSnapshot().removedShortcutExists).toBe(true)
    expect(store.getSnapshot().countsOfEachStatus.unanswered.removed).toBe(1)

    localStorage.setItem(REMOVED_IDS_KEY, JSON.stringify(['first', 'second']))
    window.dispatchEvent(
      new StorageEvent('storage', { key: REMOVED_IDS_KEY, storageArea: null }),
    )
    expect(store.getSnapshot().isRemovedAll).toBe(true)

    localStorage.setItem(REMOVED_IDS_KEY, JSON.stringify(['first']))
    window.dispatchEvent(
      new StorageEvent('storage', { key: REMOVED_IDS_KEY, storageArea: null }),
    )
    expect(store.getSnapshot().isRemovedAll).toBe(false)
    expect(store.getSnapshot().shortcut.id).toBe(second.id)
  } finally {
    stopSync()
    store.dispose()
  }
})

test('fullscreen entry requests keyboard lock before fullscreen and does not duplicate it', async () => {
  const fullscreenElement = document.documentElement
  const lockResult = Promise.withResolvers<void>()
  const lock = vi.fn(() => lockResult.promise)
  const unlock = vi.fn()
  const fullscreenDocument = {
    fullscreenElement: null as Element | null,
    documentElement: {
      requestFullscreen: vi.fn(() => Promise.resolve()),
    },
  }
  vi.stubGlobal('navigator', { keyboard: { lock, unlock } })
  vi.stubGlobal('document', fullscreenDocument)
  const store = createBrowserTrainingApi([
    shortcutFixture('reserved', {
      keyCombinations: [
        {
          altKey: false,
          ctrlKey: false,
          metaKey: true,
          shiftKey: false,
          key: 'n',
        },
      ],
    }),
  ])
  const stopLock = store.connect()

  try {
    store.commands.pressKey({
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      key: 'f',
    })
    expect(lock.mock.invocationCallOrder[0]).toBeLessThan(
      fullscreenDocument.documentElement.requestFullscreen.mock
        .invocationCallOrder[0] ?? 0,
    )
    fullscreenDocument.fullscreenElement = fullscreenElement
    window.dispatchEvent(new Event('fullscreenchange'))
    expect(lock).toHaveBeenCalledOnce()
    expect(store.getSnapshot().isKeyboardLocked).toBe(false)
    expect(store.getSnapshot().needsFullscreenMode).toBe(true)

    lockResult.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(store.getSnapshot().isKeyboardLocked).toBe(true)
    expect(store.getSnapshot().needsFullscreenMode).toBe(false)

    fullscreenDocument.fullscreenElement = null
    window.dispatchEvent(new Event('fullscreenchange'))
    expect(store.getSnapshot().isKeyboardLocked).toBe(false)
    expect(store.getSnapshot().needsFullscreenMode).toBe(true)
    expect(unlock).toHaveBeenCalledOnce()
  } finally {
    stopLock()
    store.dispose()
    vi.unstubAllGlobals()
  }
})

test('leaving fullscreen invalidates a pending keyboard lock and reentry can acquire a new one', async () => {
  const staleLock = Promise.withResolvers<void>()
  const currentLock = Promise.withResolvers<void>()
  const lock = vi
    .fn()
    .mockReturnValueOnce(staleLock.promise)
    .mockReturnValueOnce(currentLock.promise)
  const unlock = vi.fn()
  const fullscreenDocument = {
    fullscreenElement: document.documentElement as Element | null,
  }
  const fullscreenElement = document.documentElement
  vi.stubGlobal('navigator', { keyboard: { lock, unlock } })
  vi.stubGlobal('document', fullscreenDocument)
  const store = createBrowserTrainingApi([])
  const stopLock = store.connect()

  try {
    fullscreenDocument.fullscreenElement = null
    window.dispatchEvent(new Event('fullscreenchange'))
    staleLock.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(store.getSnapshot().isKeyboardLocked).toBe(false)

    fullscreenDocument.fullscreenElement = fullscreenElement
    window.dispatchEvent(new Event('fullscreenchange'))
    currentLock.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(store.getSnapshot().isKeyboardLocked).toBe(true)
    expect(lock).toHaveBeenCalledTimes(2)
  } finally {
    stopLock()
    store.dispose()
    vi.unstubAllGlobals()
  }
})
