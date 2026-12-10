# UI and application interface

The training UI consumes the local `TrainingApi` contract in
`src/application/training-api.d.ts`. It does not need to know how questions are
selected, answers are scored, progress is saved, or browser capabilities are
acquired. This interface is an in-process TypeScript API.

## Responsibilities

| Area | Responsibility |
| --- | --- |
| `src/application/` | Immutable training snapshots, intent commands, subscriptions, and application lifetime |
| `src/models/` | Question selection, scoring, answer interpretation, and progress calculations |
| `src/browser/` | Production storage, fullscreen, keyboard lock, and browser capability adapters |
| `src/composables/` | Connecting browser input and the application to Preact lifecycles |
| `src/views/TrainingScreen.tsx` and `src/components/` | Rendering snapshots and invoking commands |

The existing dialogs retain their own presentation state, draft selections,
focus management, and animations. Key labels and symbols are presentation
formatting; they do not require the runtime keyboard interpreter.

## Reading and updating training state

`getSnapshot()` returns plain readonly data: the current question, feedback,
pressed keys, correct key combinations, description tokens, selected categories,
and progress summaries. Snapshots contain no model instances, mutable collections,
DOM nodes, or storage handles. Previously returned snapshots stay unchanged.
Snapshot identity remains stable until the application publishes an update.
Use `hasPressedSomeKey` for the existing input-display branch rather than
deriving it from `pressedKeys.length`: releasing a modifier can leave an active
input display with an empty key list.

Use the commands on `api.commands` to change training state:

| Intent | Command |
| --- | --- |
| Submit normalized keyboard input | `pressKey(input)`, `releaseKey(key)` |
| Move to another question | `skip()` |
| Exclude the current question | `excludeCurrent()` |
| Reveal an answer for self scoring | `revealAnswer()` |
| Record a self-scored answer | `scoreSelf(correct)` |
| Open or close training selection | `openSelection()`, `closeSelection()` |
| Commit a tool and its categories | `selectToolAndCategories(tool, categories)` |
| Restore excluded questions | `restoreExcluded()` |
| Request a fullscreen change | `toggleFullscreen()` |

Commands share the session rules used by keyboard input. They do not manufacture
keyboard events. Commands that are unavailable for the current training state
have no effect; self scoring requires a revealed answer, and delayed answer
feedback cannot be submitted a second time. Browser confirmation for restoring
questions is supplied by the browser adapter.

Description tokens already identify keys and ordinary text. The UI chooses how
to render each token without parsing shortcut descriptions or calling model
classes. Tool and category progress comes from the same published snapshot as
the rest of the screen.

## Subscriptions and lifetime

Subscribe to updates, read the new snapshot in the listener, and unsubscribe when
the consumer is removed. `connect()` starts the external progress and capability
subscriptions and returns their cleanup function. `dispose()` ends the
application's lifetime; it is safe to call more than once. Old timer, progress,
and capability callbacks cannot update a disposed application.

The browser input adapter handles keyboard layout refresh, normalization,
native Tab navigation, editable targets, modal input suspension, and repeat
events. Reuse it when changing the visible UI; those policies are separate from
the visual layout.

## Replacing the UI

`TrainingScreen` accepts a `TrainingApi`, so a different screen can consume the
same application or a test double. `GameView` is the browser composition wrapper:
it creates the production adapter and connects its lifetime and keyboard input.
Replace the presentation without importing session state or storage helpers into
the new components. Keep dialog and draft-selection state local to the UI.

The public contract tests exercise the real application through injected
dependencies. Presentation tests use a fake API. Existing session, persistence,
browser, and end-to-end tests continue to protect their respective behavior.
`test/ui-render-contract.test.ts` and its snapshots record the pre-refactor
markup; do not regenerate those snapshots just to accept an unintended visual
change.

Run the focused tests while editing, then run `npm run validate` with the runtime
declared in `.nvmrc` and `package.json` before handing off changes. See
[the validation guide](validation.md).
