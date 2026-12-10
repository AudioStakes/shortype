import KeyList from '@/components/KeyList'
import ShortcutDescription from '@/components/ShortcutDescription'
import GameKey from '@/stores/game-key'
import { useStrictContext } from '@/utils/use-strict-context'

export default function CorrectAnswer() {
  const { snapshot: state } = useStrictContext(GameKey, 'GameKey')

  return (
    <div class="h-fit min-h-[9rem] w-full max-w-[54rem] flex flex-col justify-center content-center relative">
      {state.isWrongKeyPressed || state.isShowCorrectKeyPressed ? (
        <div
          class="max-w-full px-3 sm:px-12 py-4 self-center text-green-700 bg-green-100/50 rounded-lg"
          data-testid="correct-key-combination"
        >
          <span class="text-xl my-2">正解</span>
          {state.correctAnswerUsesKeycaps ? (
            <div class="flex max-w-full flex-wrap justify-center gap-y-4">
              {state.correctKeyCombinations.map((keys, index) => (
                <div
                  key={keys.join('+')}
                  class="flex max-w-full flex-wrap items-center justify-center"
                >
                  {index > 0 ? (
                    <span class="mx-8 my-auto text-xl">もしくは</span>
                  ) : null}
                  <KeyList keys={keys} />
                </div>
              ))}
            </div>
          ) : (
            <ShortcutDescription />
          )}
        </div>
      ) : null}
    </div>
  )
}
