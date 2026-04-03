import { addDays, addHours, format, isAfter, isBefore, set } from 'date-fns'
import type { ReminderCadence, ReminderActionResult, TimeConfirmation } from '../types'

export function formatDateTime(value: string | null, preferredTimeFormat: '24h' | '12h') {
  if (!value) {
    return 'Not set'
  }

  return format(new Date(value), preferredTimeFormat === '24h' ? 'dd MMM, HH:mm' : 'dd MMM, p')
}

export function cadenceLabel(cadence: ReminderCadence) {
  switch (cadence) {
    case 'hourly':
      return 'Hourly'
    case 'every_2_hours':
      return 'Every 2h'
    case 'daily':
      return 'Daily'
    default:
      return 'Once'
  }
}

export function advanceReminder(
  reminderAt: string,
  cadence: ReminderCadence,
  dueAt: string | null,
  now = new Date(),
): ReminderActionResult {
  const sentAt = now.toISOString()

  if (cadence === 'none') {
    return {
      nextReminderAt: null,
      lastReminderSentAt: sentAt,
    }
  }

  let next = new Date(reminderAt)

  while (!isAfter(next, now)) {
    if (cadence === 'hourly') {
      next = addHours(next, 1)
    } else if (cadence === 'every_2_hours') {
      next = addHours(next, 2)
    } else {
      next = addDays(next, 1)
    }
  }

  if (dueAt && isAfter(next, new Date(dueAt))) {
    return {
      nextReminderAt: null,
      lastReminderSentAt: sentAt,
    }
  }

  return {
    nextReminderAt: next.toISOString(),
    lastReminderSentAt: sentAt,
  }
}

export function resolvePendingConfirmation(
  confirmation: {
    hour: number
    minute: number
    dayOffset: number
  },
  choice: TimeConfirmation,
  now = new Date(),
) {
  let hour = confirmation.hour

  if (choice === 'subha' && hour === 12) {
    hour = 0
  } else if (choice === 'shaam' && hour < 12) {
    hour += 12
  }

  let date = addDays(now, confirmation.dayOffset)
  date = set(date, {
    hours: hour,
    minutes: confirmation.minute,
    seconds: 0,
    milliseconds: 0,
  })

  if (confirmation.dayOffset === 0 && isBefore(date, now)) {
    date = addDays(date, 1)
  }

  return date.toISOString()
}
