import { h, render as renderPreact } from 'preact'
import { act } from 'preact/test-utils'
import { expect, test, vi } from 'vitest'

import type { TrainingApi } from '@/application/training-api'
import {
  createBrowserTrainingApi,
  createBrowserTrainingDeps,
} from '@/browser/training-api'
import { useTrainingBrowserInput } from '@/composables/use-training-browser-input'
import { REMOVED_IDS_KEY } from '@/constants/local-storage-keys'
import Keyboard from '@/utils/keyboard'
import * as fullscreen from '@/utils/toggle-fullscreen'
import { render, waitFor } from './dom-helpers'
import { shortcutFixture } from './shortcut-fixture'

const InputHarness = ({
  api,
  paused = false,
}: {
  api: TrainingApi
  paused?: boolean
}) => {
  useTrainingBrowserInput(api, paused)
  return h(
    'section',
    null,
    h('input', null),
    h('button', { type: 'button' }, 'action'),
    h(
      'dialog',
      { open: true },
      h('button', { type: 'button' }, 'dialog action'),
    ),
  )
}

const spyInput = (api: TrainingApi) => {
  const pressKey = vi.fn(api.commands.pressKey)
  const releaseKey = vi.fn(api.commands.releaseKey)
  return {
    api: { ...api, commands: { ...api.commands, pressKey, releaseKey } },
    pressKey,
    releaseKey,
  }
}

const keyEvent = (type: 'keydown' | 'keyup', options: KeyboardEventInit = {}) =>
  new KeyboardEvent(type, {
    bubbles: true,
    cancelable: true,
    key: 'q',
    code: 'KeyQ',
    ...options,
  })

test('browser input normalizes physical keys before sending application commands', async () => {
  const getLayoutMap = vi.fn().mockResolvedValue(new Map([['KeyQ', 'm']]))
  vi.stubGlobal('navigator', { keyboard: { getLayoutMap } })
  const application = createBrowserTrainingApi([shortcutFixture('physical')])
  const { api, pressKey, releaseKey } = spyInput(application)
  const view = render(h(InputHarness, { api }))

  try {
    await waitFor(() => expect(getLayoutMap).toHaveBeenCalledOnce())
    await act(async () => {
      await Promise.resolve()
      window.dispatchEvent(keyEvent('keydown', { metaKey: true }))
    })

    expect(pressKey).toHaveBeenCalledWith({
      altKey: false,
      ctrlKey: false,
      metaKey: true,
      shiftKey: false,
      key: 'm',
    })
    expect(application.getSnapshot().isCorrectKeyPressed).toBe(true)
    window.dispatchEvent(keyEvent('keyup'))
    expect(releaseKey).toHaveBeenCalledWith('m')
  } finally {
    view.unmount()
    application.dispose()
  }
})

test('browser input preserves native controls, dialogs, repeat suppression, and Tab navigation', () => {
  const application = createBrowserTrainingApi([shortcutFixture('controls')])
  const { api, pressKey, releaseKey } = spyInput(application)
  const view = render(h(InputHarness, { api }))

  try {
    const editable = keyEvent('keydown')
    view.container.querySelector('input')?.dispatchEvent(editable)
    const activation = keyEvent('keydown', { key: 'Enter', code: 'Enter' })
    view.container.querySelector('button')?.dispatchEvent(activation)
    const dialog = keyEvent('keydown')
    view.container.querySelector('dialog button')?.dispatchEvent(dialog)
    const repeated = keyEvent('keydown', { repeat: true })
    window.dispatchEvent(repeated)

    expect(editable.defaultPrevented).toBe(false)
    expect(activation.defaultPrevented).toBe(false)
    expect(dialog.defaultPrevented).toBe(false)
    expect(repeated.defaultPrevented).toBe(true)
    expect(pressKey).not.toHaveBeenCalled()

    const tab = keyEvent('keydown', { key: 'Tab', code: 'Tab' })
    window.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(false)
    expect(pressKey).toHaveBeenCalledOnce()
    expect(application.getSnapshot().isWrongKeyPressed).toBe(false)

    const release = keyEvent('keyup', { key: 'Meta', code: 'MetaLeft' })
    view.container.querySelector('button')?.dispatchEvent(release)
    expect(release.defaultPrevented).toBe(false)
    expect(releaseKey).toHaveBeenCalledWith('Meta')
    view.container.querySelector('dialog button')?.dispatchEvent(release)
    expect(releaseKey).toHaveBeenCalledOnce()
  } finally {
    view.unmount()
    application.dispose()
  }
})

test.each([
  { paused: true, empty: false },
  { paused: false, empty: true },
])('browser input pauses keydown while still forwarding releases: $paused/$empty', ({
  paused,
  empty,
}) => {
  const application = createBrowserTrainingApi(
    empty ? [] : [shortcutFixture('paused')],
  )
  const { api, pressKey, releaseKey } = spyInput(application)
  const view = render(h(InputHarness, { api, paused }))

  try {
    const down = keyEvent('keydown')
    window.dispatchEvent(down)
    window.dispatchEvent(keyEvent('keyup'))
    expect(down.defaultPrevented).toBe(false)
    expect(pressKey).not.toHaveBeenCalled()
    expect(releaseKey).toHaveBeenCalledOnce()
  } finally {
    view.unmount()
    application.dispose()
  }
})

test('replacing an API aborts its layout lookup and detaches input and refresh listeners on unmount', async () => {
  const oldLayout = Promise.withResolvers<Map<string, string>>()
  const currentLayout = Promise.withResolvers<Map<string, string>>()
  const getLayoutMap = vi
    .fn()
    .mockReturnValueOnce(oldLayout.promise)
    .mockReturnValueOnce(currentLayout.promise)
    .mockResolvedValue(new Map([['KeyQ', 'm']]))
  vi.stubGlobal('navigator', { keyboard: { getLayoutMap } })
  const setLayout = vi.spyOn(Keyboard.prototype, 'setKeyboardLayoutMap')
  const first = createBrowserTrainingApi([shortcutFixture('first')])
  const second = createBrowserTrainingApi([shortcutFixture('second')])
  const firstInput = spyInput(first)
  const secondInput = spyInput(second)
  const host = document.createElement('div')
  document.body.appendChild(host)

  try {
    await act(() =>
      renderPreact(h(InputHarness, { api: firstInput.api }), host),
    )
    await waitFor(() => expect(getLayoutMap).toHaveBeenCalledOnce())
    const oldSignal = setLayout.mock.calls[0]?.[1]
    expect(oldSignal?.aborted).toBe(false)

    await act(() =>
      renderPreact(h(InputHarness, { api: secondInput.api }), host),
    )
    await waitFor(() => expect(getLayoutMap).toHaveBeenCalledTimes(2))
    expect(oldSignal?.aborted).toBe(true)
    await act(async () => {
      currentLayout.resolve(new Map([['KeyQ', 'm']]))
      await currentLayout.promise
      oldLayout.resolve(new Map([['KeyQ', 'x']]))
      await oldLayout.promise
    })
    window.dispatchEvent(keyEvent('keydown', { metaKey: true }))
    expect(firstInput.pressKey).not.toHaveBeenCalled()
    expect(secondInput.pressKey).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'm' }),
    )

    window.dispatchEvent(new Event('focus'))
    expect(getLayoutMap).toHaveBeenCalledTimes(3)
    await act(() => renderPreact(null, host))
    expect(setLayout.mock.calls[1]?.[1]?.aborted).toBe(true)
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(keyEvent('keydown'))
    expect(getLayoutMap).toHaveBeenCalledTimes(3)
    expect(secondInput.pressKey).toHaveBeenCalledOnce()
  } finally {
    await act(() => renderPreact(null, host))
    host.remove()
    first.dispose()
    second.dispose()
  }
})

test('browser dependencies allow feedback cancellation and keep the existing restore confirmation', async () => {
  vi.useFakeTimers()
  const callback = vi.fn()
  const confirmRestore = vi.fn(() => false)
  vi.stubGlobal('confirm', confirmRestore)
  const api = createBrowserTrainingApi([shortcutFixture('restore')])
  const deps = createBrowserTrainingDeps()

  try {
    const cancel = deps.scheduleRestartTyping(callback)
    cancel()
    await vi.runOnlyPendingTimersAsync()
    expect(callback).not.toHaveBeenCalled()

    localStorage.setItem(REMOVED_IDS_KEY, '["restore"]')
    api.commands.restoreExcluded()
    expect(confirmRestore).toHaveBeenCalledWith(
      'すべてのショートカットキーが出題されるようになります。\nよろしいですか？',
    )
    expect(localStorage.getItem(REMOVED_IDS_KEY)).toBe('["restore"]')
    confirmRestore.mockReturnValue(true)
    api.commands.restoreExcluded()
    expect(localStorage.getItem(REMOVED_IDS_KEY)).toBe('[]')
  } finally {
    api.dispose()
    vi.useRealTimers()
  }
})

test('browser composition loads the persisted catalog selection without an override', () => {
  const api = createBrowserTrainingApi()
  try {
    expect(api.getSnapshot().tool).toBe('Google Chrome')
    expect(api.getSnapshot().shortcut.id).not.toBe('')
    expect(api.getSnapshot().isRemovedAll).toBe(false)
  } finally {
    api.dispose()
  }
})

test('browser fullscreen adapter contains rejected optional capability requests', async () => {
  const toggle = vi
    .spyOn(fullscreen, 'default')
    .mockRejectedValue(new Error('Fullscreen adapter failed'))
  const deps = createBrowserTrainingDeps()
  deps.toggleFullscreen()
  await Promise.resolve()
  expect(toggle).toHaveBeenCalledOnce()
})
