import { h } from 'preact'
import { act } from 'preact/test-utils'

import Header from '@/components/Header'
import createModalStore from '@/stores/modal'
import ModalKey from '@/stores/modal-key'
import type { Shortcut } from '@/types/interfaces'
import Keyboard from '@/utils/keyboard'
import GameView from '@/views/GameView'

import { availableShortcuts, unsupportedShortcuts } from './data/shortcuts'
import { click, render, within } from './dom-helpers'

beforeEach(() => {
  // Freeze the feedback delay so snapshots capture the answer before advancing.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(Keyboard.prototype, 'key').mockImplementation(({ key }) => key)
})

afterEach(() => {
  vi.useRealTimers()
})

const renderGame = (shortcuts: readonly Shortcut[] = availableShortcuts) =>
  render(
    h(
      ModalKey.Provider,
      { value: createModalStore() },
      h(GameView, { shortcuts }),
    ),
  )

const press = async (key: string, options: KeyboardEventInit = {}) => {
  await act(() => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key,
        code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
        ...options,
      }),
    )
  })
}

const trainingMarkup = (view: ReturnType<typeof renderGame>) => {
  const question = view.container.querySelector('h2')?.parentElement
  const input = view.getByTestId('pressed-key-combination')

  // Keep DOM tags, classes, live regions, and keycap markup. The independent
  // chart's generated aria-controls ID is outside these stable screen regions.
  return {
    layout: view.container.className,
    question,
    answer: input.previousElementSibling,
    input,
    keyboardHelp: input.nextElementSibling,
  }
}

test('preserves the header logo, navigation, and keyboard hint markup', () => {
  const { container } = render(
    h(ModalKey.Provider, { value: createModalStore() }, h(Header, {})),
  )

  expect(container).toMatchSnapshot()
})

test('preserves the initial question and keyboard input markup', () => {
  expect(trainingMarkup(renderGame())).toMatchSnapshot()
})

test('preserves wrong-answer feedback and the revealed answer markup', async () => {
  const view = renderGame()

  await press('Meta', { metaKey: true })
  await press('a', { metaKey: true })

  expect(trainingMarkup(view)).toMatchSnapshot()
})

test('preserves correct-answer feedback and the entered keycaps markup', async () => {
  const view = renderGame()

  await press('Meta', { metaKey: true })
  await press('9', { metaKey: true, code: 'Digit9' })

  expect(trainingMarkup(view)).toMatchSnapshot()
})

test('preserves the self-scoring prompt, choices, and feedback markup', async () => {
  const view = renderGame(unsupportedShortcuts)

  expect(trainingMarkup(view)).toMatchSnapshot('self-scoring prompt')

  await press('c')
  expect(trainingMarkup(view)).toMatchSnapshot('self-scoring choices')

  await press('y')
  expect(trainingMarkup(view)).toMatchSnapshot('self-scoring feedback')
})

test('preserves the tool and category selection dialog markup', async () => {
  const view = renderGame()

  await press('t')
  expect(view.getByTestId('modal')).toMatchSnapshot('tool selection')

  await click(within(view.getByTestId('modal')).getByText('Google Chrome'))
  await act(async () => {
    await Promise.resolve()
  })
  expect(view.getByTestId('modal')).toMatchSnapshot('category selection')
})
