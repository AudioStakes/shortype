import { useEffect, useMemo } from 'preact/hooks'

import { createBrowserTrainingApi } from '@/browser/training-api'
import { useTrainingBrowserInput } from '@/composables/use-training-browser-input'
import useTrainingSnapshot from '@/presentation/use-training-snapshot'
import ModalKey from '@/stores/modal-key'
import type { Shortcut } from '@/types/interfaces'
import { useStrictContext } from '@/utils/use-strict-context'
import TrainingScreen from '@/views/TrainingScreen'

type Props = {
  shortcuts?: readonly Shortcut[]
}

/** Compose the production browser adapters outside the replaceable training UI. */
export default function GameView({ shortcuts }: Props) {
  const api = useMemo(() => createBrowserTrainingApi(shortcuts), [shortcuts])
  const snapshot = useTrainingSnapshot(api)
  const { modalState } = useStrictContext(ModalKey, 'ModalKey')
  const isModalVisible =
    modalState.isAboutModalVisible ||
    modalState.isPrivacyModalVisible ||
    modalState.isToolsAndCategoriesModalVisible ||
    snapshot.isSelectToolsKeyPressed

  useEffect(() => {
    const disconnect = api.connect()
    return () => {
      disconnect()
      api.dispose()
    }
  }, [api])
  useTrainingBrowserInput(api, isModalVisible)

  return <TrainingScreen api={api} />
}
