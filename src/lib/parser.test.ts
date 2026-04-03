import { describe, expect, it } from 'vitest'
import { parseTaskInput } from './parser'
import { advanceReminder, resolvePendingConfirmation } from './time'

describe('parseTaskInput', () => {
  it('parses English high confidence phrases', () => {
    const result = parseTaskInput('Send doc to Zain tomorrow 4pm', new Date('2026-04-04T10:00:00.000Z'))
    expect(result.title).toBe('Send doc to Zain')
    expect(result.dueAt).toBeTruthy()
    expect(result.pendingConfirmation).toBeNull()
  })

  it('keeps ambiguous English time pending confirmation', () => {
    const result = parseTaskInput('Send doc to Zain @ 4', new Date('2026-04-04T10:00:00.000Z'))
    expect(result.title).toBe('Send doc to Zain')
    expect(result.pendingConfirmation?.hour).toBe(4)
    expect(result.reminderAt).toBeNull()
  })

  it('parses common Roman Urdu relative phrases', () => {
    const result = parseTaskInput('zain bhai ko doc bhejna 2 ghnty bad', new Date('2026-04-04T10:00:00.000Z'))
    expect(result.title).toBe('zain bhai ko doc bhejna')
    expect(result.reminderAt).toBe('2026-04-04T12:00:00.000Z')
  })
})

describe('reminder helpers', () => {
  it('resolves subha and shaam confirmations', () => {
    const iso = resolvePendingConfirmation(
      {
        hour: 4,
        minute: 0,
        dayOffset: 0,
      },
      'shaam',
      new Date('2026-04-04T10:00:00.000Z'),
    )

    expect(iso).toBe('2026-04-04T11:00:00.000Z')
  })

  it('advances recurring reminders until after now', () => {
    const result = advanceReminder(
      '2026-04-04T10:00:00.000Z',
      'hourly',
      '2026-04-04T18:00:00.000Z',
      new Date('2026-04-04T12:30:00.000Z'),
    )

    expect(result.nextReminderAt).toBe('2026-04-04T13:00:00.000Z')
  })
})
