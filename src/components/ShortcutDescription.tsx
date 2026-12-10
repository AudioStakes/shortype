import Key from '@/components/Key'
import GameKey from '@/stores/game-key'
import { useStrictContext } from '@/utils/use-strict-context'

type Props = {
  isFillInBlankMode?: boolean
}

export default function ShortcutDescription({
  isFillInBlankMode = false,
}: Props) {
  const { snapshot } = useStrictContext(GameKey, 'GameKey')
  const words = isFillInBlankMode
    ? snapshot.pressedDescriptionTokens
    : snapshot.correctDescriptionTokens

  return (
    <div class="flex flex-wrap justify-center items-center align-center space-x-2">
      {words.map(({ value: word, isKey }, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: tokens keep their position as blank keys are filled
        <div key={`${word}-${index}`}>
          {isKey ? (
            <Key keyName={word} class="scale-[0.8]" />
          ) : (
            <span class="text-xl">{word}</span>
          )}
        </div>
      ))}
    </div>
  )
}
