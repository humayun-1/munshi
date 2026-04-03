import * as chrono from 'chrono-node'
import { addHours, set } from 'date-fns'
import type { ParsedTaskDraft } from '../types'

const ROMAN_URDU_DAY_PARTS = {
  subha: 0,
  shaam: 12,
  raat: 12,
} as const

function cleanTitle(input: string, fragment: string) {
  return input.replace(fragment, ' ').replace(/\s+/g, ' ').trim()
}

function normalizeRomanUrdu(input: string) {
  return input
    .toLowerCase()
    .replace(/\bbje\b/g, 'bjy')
    .replace(/\bbajay\b/g, 'bjy')
    .replace(/\bghanta\b/g, 'ghnty')
    .replace(/\bghante\b/g, 'ghnty')
    .replace(/\bghnta\b/g, 'ghnty')
    .replace(/\bghnte\b/g, 'ghnty')
}

function parseRomanUrdu(input: string, now: Date): ParsedTaskDraft | null {
  const normalized = normalizeRomanUrdu(input)

  const relative = normalized.match(/(\d{1,2})\s*ghnty\s*(bad|baad)/)
  if (relative) {
    const hours = Number(relative[1])
    const target = addHours(now, hours)
    return {
      title: cleanTitle(input, relative[0]),
      dueAt: target.toISOString(),
      reminderAt: target.toISOString(),
      pendingConfirmation: null,
      parseHint: `Reminder set for ${hours} hour(s) from now.`,
    }
  }

  const dayPart = normalized.match(/\b(subha|shaam|raat)\b/)
  const absolute = normalized.match(/(\d{1,2})(?::(\d{2}))?\s*bjy/)
  if (absolute && dayPart) {
    const baseHour = Number(absolute[1]) % 12
    const minute = Number(absolute[2] ?? '0')
    const dayOffset = normalized.includes('kal') ? 1 : 0
    const hour = baseHour + ROMAN_URDU_DAY_PARTS[dayPart[1] as keyof typeof ROMAN_URDU_DAY_PARTS]
    let resolved = set(now, {
      hours: hour,
      minutes: minute,
      seconds: 0,
      milliseconds: 0,
    })

    if (dayOffset === 1 || resolved <= now) {
      resolved = set(new Date(now.getTime() + 24 * 60 * 60 * 1000), {
        hours: hour,
        minutes: minute,
        seconds: 0,
        milliseconds: 0,
      })
    }

    return {
      title: cleanTitle(cleanTitle(input, absolute[0]), dayPart[0]),
      dueAt: resolved.toISOString(),
      reminderAt: resolved.toISOString(),
      pendingConfirmation: null,
      parseHint: `Detected ${dayPart[1]} reminder.`,
    }
  }

  const ambiguous = normalized.match(/(?:^|[@\s])(\d{1,2})(?::(\d{2}))?\s*bjy\b/)
  if (ambiguous) {
    return {
      title: cleanTitle(input, ambiguous[0]),
      dueAt: null,
      reminderAt: null,
      pendingConfirmation: {
        hour: Number(ambiguous[1]),
        minute: Number(ambiguous[2] ?? '0'),
        dayOffset: normalized.includes('kal') ? 1 : 0,
        sourceText: ambiguous[0].trim(),
      },
      parseHint: 'Confirm Subha or Shaam to set the reminder.',
    }
  }

  if (normalized.includes('aj raat')) {
    let resolved = set(now, {
      hours: 21,
      minutes: 0,
      seconds: 0,
      milliseconds: 0,
    })

    if (resolved <= now) {
      resolved = new Date(resolved.getTime() + 24 * 60 * 60 * 1000)
    }

    return {
      title: cleanTitle(input, 'aj raat'),
      dueAt: resolved.toISOString(),
      reminderAt: resolved.toISOString(),
      pendingConfirmation: null,
      parseHint: 'Detected tonight reminder.',
    }
  }

  return null
}

function parseEnglishAmbiguous(input: string): ParsedTaskDraft | null {
  const match = input.match(/(?:@|at)\s*(\d{1,2})(?::(\d{2}))?\b/i)
  if (!match) {
    return null
  }

  const hasDayPart = /\b(am|pm|morning|evening|night)\b/i.test(input)
  if (hasDayPart) {
    return null
  }

  return {
    title: cleanTitle(input, match[0]),
    dueAt: null,
    reminderAt: null,
    pendingConfirmation: {
      hour: Number(match[1]),
      minute: Number(match[2] ?? '0'),
      dayOffset: /\btomorrow\b/i.test(input) ? 1 : 0,
      sourceText: match[0],
    },
    parseHint: 'Confirm Subha or Shaam to lock the reminder time.',
  }
}

export function parseTaskInput(input: string, now = new Date()): ParsedTaskDraft {
  const trimmed = input.trim()

  if (!trimmed) {
    return {
      title: '',
      dueAt: null,
      reminderAt: null,
      pendingConfirmation: null,
      parseHint: null,
    }
  }

  const englishAmbiguous = parseEnglishAmbiguous(trimmed)
  if (englishAmbiguous) {
    return englishAmbiguous
  }

  const romanUrdu = parseRomanUrdu(trimmed, now)
  if (romanUrdu) {
    return romanUrdu
  }

  const chronoResult = chrono.parse(trimmed, now, { forwardDate: true })[0]
  if (chronoResult) {
    const resolved = chronoResult.start.date()
    return {
      title: cleanTitle(trimmed, chronoResult.text),
      dueAt: resolved.toISOString(),
      reminderAt: resolved.toISOString(),
      pendingConfirmation: null,
      parseHint: 'Detected reminder time from your text.',
    }
  }

  return {
    title: trimmed,
    dueAt: null,
    reminderAt: null,
    pendingConfirmation: null,
    parseHint: null,
  }
}
