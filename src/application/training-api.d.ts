/** The UI-facing contract. No DOM, framework, storage or model instances cross it. */
export type TrainingKeyInput = {
  readonly altKey: boolean
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  readonly key: string | null | undefined
}

type DescriptionToken = {
  readonly value: string
  readonly isKey: boolean
}

type CategoryProgress = {
  readonly name: string
  readonly masteredRate: number
}

type ToolProgress = {
  readonly name: string
  readonly masteredRate: number
  readonly categories: readonly CategoryProgress[]
}

type StatusCount = {
  readonly included: number
  readonly removed: number
}

export type TrainingSnapshot = {
  readonly tool: string
  readonly categories: readonly string[]
  readonly shortcut: {
    readonly id: string
    readonly app: string
    readonly category: string
    readonly action: string
    readonly isAvailable: boolean
    readonly needsFillInBlankMode: boolean
  }
  readonly pressedKeys: readonly string[]
  readonly hasPressedSomeKey: boolean
  readonly correctKeyCombinations: readonly (readonly string[])[]
  readonly correctAnswerUsesKeycaps: boolean
  readonly correctDescriptionTokens: readonly DescriptionToken[]
  readonly pressedDescriptionTokens: readonly DescriptionToken[]
  readonly isListeningKeyboardEvent: boolean
  readonly isCorrectKeyPressed: boolean
  readonly isWrongKeyPressed: boolean
  readonly isRemoveKeyPressed: boolean
  readonly isSelectToolsKeyPressed: boolean
  readonly isShowCorrectKeyPressed: boolean
  readonly isMarkedSelfAsCorrect: boolean
  readonly isMarkedSelfAsWrong: boolean
  readonly isShakingKeyCombinationView: boolean
  readonly isFullscreenMode: boolean
  readonly isKeyboardLocked: boolean
  readonly needsFullscreenMode: boolean
  readonly removedShortcutExists: boolean
  readonly isRemovedAll: boolean
  readonly countsOfEachStatus: {
    readonly mastered: StatusCount
    readonly unmastered: StatusCount
    readonly unanswered: StatusCount
  }
  readonly tools: readonly ToolProgress[]
}

export type TrainingCommands = {
  readonly pressKey: (input: TrainingKeyInput) => void
  readonly releaseKey: (key: string) => void
  readonly skip: () => void
  readonly excludeCurrent: () => void
  readonly revealAnswer: () => void
  readonly scoreSelf: (correct: boolean) => void
  readonly openSelection: () => void
  readonly closeSelection: () => void
  readonly selectToolAndCategories: (
    tool: string,
    categories: readonly string[],
  ) => void
  readonly restoreExcluded: () => void
  readonly toggleFullscreen: () => void
}

export interface TrainingApi {
  /** Stable identity until a completed update publishes a new immutable snapshot. */
  getSnapshot(): TrainingSnapshot
  subscribe(listener: () => void): () => void
  readonly commands: TrainingCommands
  /** Connect external progress/capability events; the returned cleanup disconnects. */
  connect(): () => void
  /** Idempotent final cleanup. Late callbacks and commands have no effect. */
  dispose(): void
}
