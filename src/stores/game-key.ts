import { createContext } from 'preact'

import type {
  TrainingCommands,
  TrainingSnapshot,
} from '@/application/training-api'

interface TrainingPresentation {
  readonly snapshot: TrainingSnapshot
  readonly commands: TrainingCommands
}

const GameKey = createContext<TrainingPresentation | undefined>(undefined)
export default GameKey
