import { h } from 'preact'
import { useState } from 'preact/hooks'
import { act } from 'preact/test-utils'
import { expect, test, vi } from 'vitest'

import type { TrainingApi, TrainingSnapshot } from '@/application/training-api'
import createModalStore from '@/stores/modal'
import ModalKey from '@/stores/modal-key'
import TrainingScreen from '@/views/TrainingScreen'

import { click, render, waitFor, within } from './dom-helpers'

const createFakeApi = (overrides: Partial<TrainingSnapshot> = {}) => {
  let snapshot: TrainingSnapshot = {
    tool: 'Aster Editor',
    categories: ['Editing'],
    shortcut: {
      id: 'editor-duplicate',
      app: 'Aster Editor',
      category: 'Editing',
      action: 'Duplicate the selected line',
      isAvailable: true,
      needsFillInBlankMode: false,
    },
    pressedKeys: [],
    hasPressedSomeKey: false,
    correctKeyCombinations: [['Meta', 'd']],
    correctAnswerUsesKeycaps: true,
    correctDescriptionTokens: [
      { value: 'Meta', isKey: true },
      { value: '+', isKey: false },
      { value: 'd', isKey: true },
    ],
    pressedDescriptionTokens: [],
    isListeningKeyboardEvent: true,
    isCorrectKeyPressed: false,
    isWrongKeyPressed: false,
    isRemoveKeyPressed: false,
    isSelectToolsKeyPressed: false,
    isShowCorrectKeyPressed: false,
    isMarkedSelfAsCorrect: false,
    isMarkedSelfAsWrong: false,
    isShakingKeyCombinationView: false,
    isFullscreenMode: false,
    isKeyboardLocked: false,
    needsFullscreenMode: false,
    removedShortcutExists: false,
    isRemovedAll: false,
    countsOfEachStatus: {
      mastered: { included: 1, removed: 0 },
      unmastered: { included: 1, removed: 0 },
      unanswered: { included: 2, removed: 0 },
    },
    tools: [
      {
        name: 'Aster Editor',
        masteredRate: 25,
        categories: [
          { name: 'Editing', masteredRate: 50 },
          { name: 'Navigation', masteredRate: 0 },
        ],
      },
    ],
    ...overrides,
  }
  const listeners = new Set<() => void>()
  const capturedListeners: Array<() => void> = []
  const unsubscribe = vi.fn()
  const commands = {
    pressKey: vi.fn(),
    releaseKey: vi.fn(),
    skip: vi.fn(),
    excludeCurrent: vi.fn(),
    revealAnswer: vi.fn(),
    scoreSelf: vi.fn(),
    openSelection: vi.fn(),
    closeSelection: vi.fn(),
    selectToolAndCategories: vi.fn(),
    restoreExcluded: vi.fn(),
    toggleFullscreen: vi.fn(),
  }
  const api = {
    getSnapshot: vi.fn(() => snapshot),
    commands,
    subscribe: vi.fn((listener: () => void) => {
      listeners.add(listener)
      capturedListeners.push(listener)
      return () => {
        listeners.delete(listener)
        unsubscribe()
      }
    }),
    connect: vi.fn(() => vi.fn()),
    dispose: vi.fn(),
  } satisfies TrainingApi
  return {
    api,
    commands,
    capturedListeners,
    unsubscribe,
    replace: (next: Partial<TrainingSnapshot>) => {
      snapshot = { ...snapshot, ...next }
    },
    publish: (next: Partial<TrainingSnapshot> = {}) => {
      snapshot = { ...snapshot, ...next }
      for (const listener of listeners) {
        listener()
      }
    },
  }
}

const present = (api: TrainingApi) =>
  h(
    ModalKey.Provider,
    { value: createModalStore() },
    h(TrainingScreen, { api }),
  )

test('the presentation renders a supplied API snapshot without a training model or real catalog', () => {
  const { api } = createFakeApi()
  const { container, getByText } = render(present(api))
  expect(getByText('Aster Editor').isConnected).toBe(true)
  expect(getByText('Editing').isConnected).toBe(true)
  expect(container.querySelector('h2')?.textContent).toBe(
    'Duplicate the selected line',
  )
  expect(getByText('ショートカットキーを入力してください...').isConnected).toBe(
    true,
  )
  expect(
    container.querySelector('[aria-label="習熟度 25% の詳細"]'),
  ).not.toBeNull()
  expect(api.connect).not.toHaveBeenCalled()
  expect(api.dispose).not.toHaveBeenCalled()
})

test('published snapshots update pressed keys, correct answers, and accessible feedback', async () => {
  const fake = createFakeApi()
  const { container, getByTestId, unmount } = render(present(fake.api))
  await act(() =>
    fake.publish({
      pressedKeys: ['Meta', 'x'],
      hasPressedSomeKey: true,
      isWrongKeyPressed: true,
    }),
  )
  expect(
    getByTestId('pressed-key-combination').querySelector('[data-testid="x"]'),
  ).not.toBeNull()
  expect(
    getByTestId('correct-key-combination').querySelector('[data-testid="d"]'),
  ).not.toBeNull()
  expect(container.querySelector('[role="status"]')?.textContent).toBe(
    '不正解です。正解を確認してください',
  )
  await act(() =>
    fake.publish({ isWrongKeyPressed: false, isCorrectKeyPressed: true }),
  )
  expect(getByTestId('correct-key-pressed').isConnected).toBe(true)
  expect(container.querySelector('[role="status"]')?.textContent).toBe(
    '正解です',
  )
  unmount()
  expect(fake.unsubscribe).toHaveBeenCalledOnce()
  expect(fake.api.dispose).not.toHaveBeenCalled()
})

test('tool and category choices come from the API and submit one semantic selection command', async () => {
  const fake = createFakeApi({ isSelectToolsKeyPressed: true })
  const { container } = render(present(fake.api))
  const dialog = container.querySelector('dialog[open]')
  if (!dialog) {
    throw new Error('Missing selection dialog')
  }
  await click(within(dialog).getByText('Aster Editor'))
  await click(within(dialog).getByText('すべての選択を外す'))
  await click(within(dialog).getByText('Navigation'))
  await click(within(dialog).getByText('選んだカテゴリーの練習をはじめる'))
  expect(fake.commands.selectToolAndCategories.mock.calls).toEqual([
    ['Aster Editor', ['Navigation']],
  ])
  expect(fake.commands.pressKey).not.toHaveBeenCalled()
  expect(fake.api.getSnapshot().categories).toEqual(['Editing'])
})

test('dialog cancellation delegates to the API close command', async () => {
  const fake = createFakeApi({ isSelectToolsKeyPressed: true })
  const { container } = render(present(fake.api))
  const dialog = container.querySelector('dialog[open]')
  if (!dialog) {
    throw new Error('Missing selection dialog')
  }
  await act(() => {
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
  expect(fake.commands.closeSelection).toHaveBeenCalledOnce()
  expect(fake.commands.selectToolAndCategories).not.toHaveBeenCalled()
})

test('category selection safely handles a tool removed by a published API update', async () => {
  const fake = createFakeApi({ isSelectToolsKeyPressed: true })
  const { container } = render(present(fake.api))
  const dialog = container.querySelector('dialog[open]')
  if (!dialog) {
    throw new Error('Missing selection dialog')
  }
  await click(within(dialog).getByText('Aster Editor'))
  expect(within(dialog).getByText('Editing').isConnected).toBe(true)
  await act(() => fake.publish({ tools: [] }))
  expect(within(dialog).queryByText('Editing')).toBeNull()
  expect(within(dialog).queryByText('Navigation')).toBeNull()
  expect(
    within(dialog)
      .getByText('選んだカテゴリーの練習をはじめる')
      .getAttribute('disabled'),
  ).not.toBeNull()
  expect(fake.commands.selectToolAndCategories).not.toHaveBeenCalled()
})

test('exhausted sessions render the same restore action and delegate restoration to the API', async () => {
  const fake = createFakeApi({
    isRemovedAll: true,
    removedShortcutExists: true,
  })
  const { container, getByText } = render(present(fake.api))
  expect(
    getByText('出題できるショートカットキーがありません。').isConnected,
  ).toBe(true)
  expect(
    container.querySelector('[data-testid="pressed-key-combination"]'),
  ).toBeNull()
  await click(getByText('出題しないリストを空にする'))
  expect(fake.commands.restoreExcluded).toHaveBeenCalledOnce()
  expect(fake.commands.pressKey).not.toHaveBeenCalled()
})

test('a snapshot changed while subscribing is rendered even without a notification', async () => {
  const fake = createFakeApi()
  const subscribe = fake.api.subscribe.getMockImplementation()
  if (!subscribe) {
    throw new Error('Missing fake subscription')
  }
  fake.api.subscribe.mockImplementationOnce((listener) => {
    fake.replace({
      shortcut: {
        ...fake.api.getSnapshot().shortcut,
        action: 'Updated before subscription',
      },
    })
    return subscribe(listener)
  })
  const { container } = render(present(fake.api))
  await waitFor(() =>
    expect(container.querySelector('h2')?.textContent).toBe(
      'Updated before subscription',
    ),
  )
})

test('replacing the API unsubscribes the old source and ignores its late notifications', async () => {
  const first = createFakeApi()
  const second = createFakeApi({
    shortcut: {
      ...first.api.getSnapshot().shortcut,
      action: 'Question from the replacement API',
    },
  })
  const Harness = () => {
    const [api, setApi] = useState(first.api)
    return h(
      'div',
      null,
      h(
        'button',
        { type: 'button', onClick: () => setApi(second.api) },
        'Replace API',
      ),
      present(api),
    )
  }
  const { container, getByText, unmount } = render(h(Harness, {}))
  await click(getByText('Replace API'))
  expect(container.querySelector('h2')?.textContent).toBe(
    'Question from the replacement API',
  )
  expect(first.unsubscribe).toHaveBeenCalledOnce()
  await act(() => first.capturedListeners[0]?.())
  expect(container.querySelector('h2')?.textContent).toBe(
    'Question from the replacement API',
  )
  unmount()
  expect(second.unsubscribe).toHaveBeenCalledOnce()
  await act(() => second.capturedListeners[0]?.())
  expect(second.api.dispose).not.toHaveBeenCalled()
})
