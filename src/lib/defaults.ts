import type { AppState, Project, Task, UserSettings } from '../types'

const now = new Date().toISOString()

export const DEFAULT_SETTINGS: UserSettings = {
  slackWebhookUrl: '',
  desktopNotifications: false,
  preferredTimeFormat: '24h',
  activeHoursStart: '12:00',
  activeHoursEnd: '02:00',
}

export const DEFAULT_PROJECTS: Project[] = [
  {
    id: crypto.randomUUID(),
    name: 'Builder App',
    color: '#5b8cff',
    archived: false,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: crypto.randomUUID(),
    name: 'Personal',
    color: '#34c759',
    archived: false,
    createdAt: now,
    updatedAt: now,
  },
]

export const DEFAULT_TASKS: Task[] = [
  {
    id: crypto.randomUUID(),
    title: 'Send API docs to Zain',
    note: 'Slack-first reminder flow',
    label: 'note',
    projectId: DEFAULT_PROJECTS[0]?.id ?? null,
    status: 'pending',
    priority: 'high',
    dueAt: null,
    reminderAt: null,
    reminderCadence: 'none',
    slackNotify: true,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    lastReminderSentAt: null,
    pendingConfirmation: null,
  },
]

export const DEFAULT_STATE: AppState = {
  tasks: DEFAULT_TASKS,
  projects: DEFAULT_PROJECTS,
  settings: DEFAULT_SETTINGS,
  selectedTaskId: DEFAULT_TASKS[0]?.id ?? null,
  activeSection: 'overview',
  windowMode: 'sticky',
}
