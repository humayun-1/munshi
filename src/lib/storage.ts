import { DEFAULT_STATE } from './defaults'
import type { AppState, Task } from '../types'

const STORAGE_KEY = 'munshi-app-state-v1'

function normalizeTask(task: Task): Task {
  return {
    ...task,
    label: task.label ?? 'note',
  }
}

export function loadState(): AppState {
  const raw = window.localStorage.getItem(STORAGE_KEY)

  if (!raw) {
    return DEFAULT_STATE
  }

  try {
    const parsed = JSON.parse(raw) as AppState
    return {
      ...DEFAULT_STATE,
      ...parsed,
      tasks: (parsed.tasks ?? DEFAULT_STATE.tasks).map((task) => normalizeTask(task as Task)),
      settings: {
        ...DEFAULT_STATE.settings,
        ...parsed.settings,
      },
    }
  } catch {
    return DEFAULT_STATE
  }
}

export function saveState(state: AppState) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}
