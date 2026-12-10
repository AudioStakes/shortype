import IconGlyph from '@/components/IconGlyph'
import GameKey from '@/stores/game-key'
import { useStrictContext } from '@/utils/use-strict-context'

export default function QuestionShow() {
  const { snapshot: state } = useStrictContext(GameKey, 'GameKey')

  return (
    <div class="flex h-fit min-h-[4rem] w-full max-w-[54rem] flex-col space-y-2 text-center">
      <div class="flex flex-col text-base">
        <span>{state.shortcut.app}</span>
        <div>
          <span class="mr-1">{state.shortcut.category}</span>
          <span>からの出題</span>
        </div>
      </div>
      <h2
        aria-live="polite"
        aria-atomic="true"
        class={`mx-auto w-full break-words px-4 text-2xl font-bold sm:text-3xl ${state.isRemoveKeyPressed ? '[animation:fadeOut_1000ms_forwards]' : ''}`}
      >
        {state.shortcut.action}
      </h2>
      {state.isRemoveKeyPressed ? (
        <div
          class="h-16 w-16 text-gray-500 absolute self-center translate-y-3"
          data-testid="wrong-key-pressed"
        >
          <IconGlyph name="x-circle" />
        </div>
      ) : null}
    </div>
  )
}
