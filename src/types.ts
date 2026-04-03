export type TaskStatus = 'pending' | 'done'
export type TaskPriority = 'low' | 'medium' | 'high'
export type ReminderCadence = 'none' | 'hourly' | 'every_2_hours' | 'daily'
export type WindowMode = 'sticky' | 'dashboard'
export type DashboardSection = 'overview' | 'projects' | 'completed' | 'settings'
export type TimeConfirmation = 'subha' | 'shaam'

export interface Project {
  id: string
  name: string
  color: string
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface PendingTimeConfirmation {
  hour: number
  minute: number
  dayOffset: number
  sourceText: string
}

export interface Task {
  id: string
  title: string
  note: string
  label: 'note' | 'task'
  projectId: string | null
  status: TaskStatus
  priority: TaskPriority
  dueAt: string | null
  reminderAt: string | null
  reminderCadence: ReminderCadence
  slackNotify: boolean
  completedAt: string | null
  createdAt: string
  updatedAt: string
  lastReminderSentAt: string | null
  pendingConfirmation: PendingTimeConfirmation | null
}

export interface UserSettings {
  slackWebhookUrl: string
  desktopNotifications: boolean
  preferredTimeFormat: '24h' | '12h'
  activeHoursStart: string
  activeHoursEnd: string
}

export interface AppState {
  tasks: Task[]
  projects: Project[]
  settings: UserSettings
  selectedTaskId: string | null
  activeSection: DashboardSection
  windowMode: WindowMode
}

export interface ParsedTaskDraft {
  title: string
  dueAt: string | null
  reminderAt: string | null
  pendingConfirmation: PendingTimeConfirmation | null
  parseHint: string | null
}

export interface ReminderActionResult {
  nextReminderAt: string | null
  lastReminderSentAt: string
}
