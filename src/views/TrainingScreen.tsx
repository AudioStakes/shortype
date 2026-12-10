import type { TrainingApi } from '@/application/training-api'
import CorrectAnswer from '@/components/CorrectAnswer'
import KeyCombinationForm from '@/components/KeyCombinationForm'
import PieChart from '@/components/PieChart'
import QuestionShow from '@/components/QuestionShow'
import RestoreButton from '@/components/RestoreButton'
import ShortcutsShow from '@/components/ShortcutsShow'
import ToolsAndCategoriesModal from '@/components/ToolsAndCategoriesModal'
import useTrainingSnapshot from '@/presentation/use-training-snapshot'
import GameKey from '@/stores/game-key'

type Props = {
  api: TrainingApi
}

/** The training UI depends only on snapshots and commands from the public API. */
export default function TrainingScreen({ api }: Props) {
  const snapshot = useTrainingSnapshot(api)

  return (
    <GameKey.Provider value={{ snapshot, commands: api.commands }}>
      <div class="flex-1 flex flex-col">
        {!snapshot.isRemovedAll ? (
          <div class="flex-1 flex flex-col items-center overflow-x-hidden px-4">
            <PieChart />
            <QuestionShow />
            <CorrectAnswer />
            <KeyCombinationForm />
            <div class="my-4 w-full sm:my-auto">
              <ShortcutsShow />
              <RestoreButton />
            </div>
          </div>
        ) : (
          <div>
            <span>出題できるショートカットキーがありません。</span>
            <RestoreButton class="bg-blue-700 hover:bg-blue-600 text-white font-bold py-2 px-4" />
          </div>
        )}
        <ToolsAndCategoriesModal />
      </div>
    </GameKey.Provider>
  )
}
