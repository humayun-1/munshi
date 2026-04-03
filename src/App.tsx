import { useEffect, useMemo, useRef, useState } from 'react'
import { addMinutes, isBefore } from 'date-fns'
import { Bold, Check, ChevronDown, ChevronUp, GripHorizontal, Italic, LayoutDashboard, List, Minus, Pin, Send, Settings2, StickyNote, Trash2, X } from 'lucide-react'
import './index.css'
import { DEFAULT_SETTINGS } from './lib/defaults'
import { parseTaskInput } from './lib/parser'
import { loadState, saveState } from './lib/storage'
import { advanceReminder, cadenceLabel, formatDateTime, resolvePendingConfirmation } from './lib/time'
import type { AppState, Task, TimeConfirmation } from './types'

function parseReminderDuration(input: string) {
  const match = input.trim().toLowerCase().match(/^(\d{1,3})\s*(minute|minutes|min|m|hour|hours|hr|hrs|h|day|days|d)?$/)
  if (!match) {
    return null
  }

  const amount = Number.parseInt(match[1], 10)
  if (Number.isNaN(amount) || amount < 1) {
    return null
  }

  const unitToken = match[2]
  const unit =
    unitToken && ['minute', 'minutes', 'min', 'm'].includes(unitToken)
      ? 'minutes'
      : unitToken && ['day', 'days', 'd'].includes(unitToken)
        ? 'days'
        : 'hours'

  if (unit === 'hours' && amount > 48) {
    return null
  }

  if (unit === 'days' && amount > 365) {
    return null
  }

  return { amount, unit } as const
}

function getDurationSuggestions(input: string) {
  const trimmed = input.trim()
  if (!trimmed) {
    return []
  }

  const numericMatch = trimmed.match(/^(\d{1,3})$/)
  if (numericMatch) {
    const amount = Number.parseInt(numericMatch[1], 10)
    if (Number.isNaN(amount) || amount < 1) {
      return []
    }

    const suggestions = [`${amount} minutes`, `${amount} hours`, `${amount} days`]
    return suggestions
  }

  const parsed = parseReminderDuration(trimmed)
  if (!parsed) {
    return []
  }

  return [`${parsed.amount} ${parsed.unit}`]
}

function sortTasks(tasks: Task[]) {
  return [...tasks].sort((a, b) => {
    const left = a.reminderAt ?? a.dueAt ?? a.createdAt
    const right = b.reminderAt ?? b.dueAt ?? b.createdAt
    return new Date(left).getTime() - new Date(right).getTime()
  })
}

function buildSlackMessage(task: Task, timeFormat: '24h' | '12h') {
  return [
    '*Munshi Reminder*',
    `Task: ${task.title}`,
    `Due: ${formatDateTime(task.dueAt, timeFormat)}`,
    `Reminder: ${formatDateTime(task.reminderAt, timeFormat)}`,
    `Cadence: ${cadenceLabel(task.reminderCadence)}`,
  ].join('\n')
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function applyInlineFormatting(value: string) {
  return value
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
}

function renderNoteHtml(note: string) {
  const lines = escapeHtml(note).split('\n')
  const parts: string[] = []
  let listItems: string[] = []

  const flushList = () => {
    if (listItems.length === 0) {
      return
    }
    parts.push(`<ul>${listItems.join('')}</ul>`)
    listItems = []
  }

  for (const rawLine of lines) {
    const line = rawLine.trimEnd()
    if (!line.trim()) {
      flushList()
      continue
    }

    if (line.trimStart().startsWith('- ')) {
      listItems.push(`<li>${applyInlineFormatting(line.trimStart().slice(2))}</li>`)
      continue
    }

    flushList()
    parts.push(`<p>${applyInlineFormatting(line)}</p>`)
  }

  flushList()
  return parts.join('')
}

function NoteContent({ note, className }: { note: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: renderNoteHtml(note) }} />
}

function isUntimedTask(task: Task) {
  return !task.dueAt && !task.reminderAt && !task.pendingConfirmation
}

function getView() {
  const params = new URLSearchParams(window.location.search)
  return params.get('view') === 'dashboard' ? 'dashboard' : 'sticky'
}

function App() {
  const view = getView()
  const isStickyView = view === 'sticky'
  const [state, setState] = useState<AppState>(() => loadState())
  const [composer, setComposer] = useState('')
  const [stickyPinned, setStickyPinned] = useState(false)
  const [expandedStickyTaskId, setExpandedStickyTaskId] = useState<string | null>(null)
  const [selectedSection, setSelectedSection] = useState<'tasks' | 'completed' | 'settings'>('tasks')
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [settingsDraft, setSettingsDraft] = useState(() => loadState().settings)
  const [status, setStatus] = useState<string | null>(null)
  const [customReminderInput, setCustomReminderInput] = useState('')
  const reminderLoopRef = useRef(false)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)

  const tasks = state.tasks
  const activeTasks = useMemo(() => sortTasks(tasks.filter((task) => task.status === 'pending')), [tasks])
  const doneTasks = useMemo(() => sortTasks(tasks.filter((task) => task.status === 'done')).reverse(), [tasks])
  const overdueTasks = useMemo(
    () =>
      activeTasks.filter((task) => {
        if (!task.dueAt) {
          return false
        }
        return isBefore(new Date(task.dueAt), new Date())
      }),
    [activeTasks],
  )
  const selectedTask = activeTasks.find((task) => task.id === selectedTaskId) ?? activeTasks[0] ?? null
  const parsedComposer = useMemo(() => parseTaskInput(composer), [composer])
  const composerNeedsSuggestionPills = Boolean(parsedComposer.title && (!parsedComposer.reminderAt || parsedComposer.pendingConfirmation))

  useEffect(() => {
    saveState(state)
  }, [state])

  useEffect(() => {
    setSettingsDraft(state.settings)
  }, [state.settings])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'munshi-app-state-v1') {
        return
      }
      setState(loadState())
    }

    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    if (!isStickyView) {
      return
    }

    let active = true
    window.munshi?.getStickyPinState().then((result) => {
      if (active && result) {
        setStickyPinned(result.pinned)
      }
    })

    return () => {
      active = false
    }
  }, [isStickyView])

  useEffect(() => {
    if (!status || isStickyView) {
      return undefined
    }

    const timeout = window.setTimeout(() => setStatus(null), 2600)
    return () => window.clearTimeout(timeout)
  }, [isStickyView, status])

  useEffect(() => {
    if (!state.settings.desktopNotifications || !('Notification' in window)) {
      return
    }

    if (Notification.permission === 'default') {
      void Notification.requestPermission()
    }
  }, [state.settings.desktopNotifications])

  useEffect(() => {
    if (!isStickyView) {
      return
    }

    const runReminderCheck = async () => {
      if (reminderLoopRef.current) {
        return
      }

      reminderLoopRef.current = true

      try {
        const now = new Date()
        const dueReminders = state.tasks.filter((task) => {
          if (task.status !== 'pending' || !task.slackNotify || !task.reminderAt) {
            return false
          }

          const reminderAt = new Date(task.reminderAt)
          if (reminderAt > now) {
            return false
          }

          if (task.lastReminderSentAt && new Date(task.lastReminderSentAt) >= reminderAt) {
            return false
          }

          return true
        })

        for (const task of dueReminders) {
          if (!state.settings.slackWebhookUrl) {
            break
          }

          const message = buildSlackMessage(task, state.settings.preferredTimeFormat)
          const result = await window.munshi?.sendSlackMessage({
            webhookUrl: state.settings.slackWebhookUrl,
            message,
          })

          if (!result?.ok) {
            continue
          }

          if (state.settings.desktopNotifications && Notification.permission === 'granted') {
            new Notification('Munshi reminder', { body: task.title })
          }

          setState((current) => ({
            ...current,
            tasks: current.tasks.map((entry) => {
              if (entry.id !== task.id || !entry.reminderAt) {
                return entry
              }

              const advanced = advanceReminder(entry.reminderAt, entry.reminderCadence, entry.dueAt)
              return {
                ...entry,
                reminderAt: advanced.nextReminderAt,
                lastReminderSentAt: advanced.lastReminderSentAt,
                updatedAt: new Date().toISOString(),
              }
            }),
          }))
        }
      } finally {
        reminderLoopRef.current = false
      }
    }

    void runReminderCheck()
    const interval = window.setInterval(() => void runReminderCheck(), 30_000)
    return () => window.clearInterval(interval)
  }, [isStickyView, state.settings.desktopNotifications, state.settings.preferredTimeFormat, state.settings.slackWebhookUrl, state.tasks])

  const updateTask = (taskId: string, patch: Partial<Task>) => {
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              ...patch,
              updatedAt: new Date().toISOString(),
            }
          : task,
      ),
    }))
  }

  const applyComposerFormatting = (type: 'bold' | 'italic' | 'bullet') => {
    const textarea = composerRef.current
    if (!textarea) {
      return
    }

    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selectedText = composer.slice(start, end)

    if (type === 'bullet') {
      const lineStart = composer.lastIndexOf('\n', Math.max(start - 1, 0)) + 1
      const lineEndIndex = composer.indexOf('\n', end)
      const lineEnd = lineEndIndex === -1 ? composer.length : lineEndIndex
      const block = composer.slice(lineStart, lineEnd)
      const updatedBlock = block
        .split('\n')
        .map((line) => (line.trim().startsWith('- ') ? line : `- ${line}`))
        .join('\n')
      const nextValue = `${composer.slice(0, lineStart)}${updatedBlock}${composer.slice(lineEnd)}`
      setComposer(nextValue)

      window.requestAnimationFrame(() => {
        textarea.focus()
        textarea.setSelectionRange(lineStart, lineStart + updatedBlock.length)
      })
      return
    }

    const wrapper = type === 'bold' ? '**' : '*'
    const content = selectedText || (type === 'bold' ? 'bold text' : 'italic text')
    const nextValue = `${composer.slice(0, start)}${wrapper}${content}${wrapper}${composer.slice(end)}`
    setComposer(nextValue)

    window.requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + wrapper.length, start + wrapper.length + content.length)
    })
  }

  const captureTask = (
    mode: 'default' | '1h' | '2h' | '4h' | 'custom' | 'subha' | 'shaam' = 'default',
    customValue?: string,
  ) => {
    const parsed = parsedComposer
    if (!parsed.title) {
      return
    }

    const now = new Date().toISOString()
    let dueAt = parsed.dueAt
    let reminderAt = parsed.reminderAt
    const reminderCadence: Task['reminderCadence'] = 'none'
    const label: Task['label'] = 'note'
    let pendingConfirmation = parsed.pendingConfirmation

    if (mode === 'subha' || mode === 'shaam') {
      if (!parsed.pendingConfirmation) {
        return
      }
      const resolved = resolvePendingConfirmation(parsed.pendingConfirmation, mode)
      dueAt = resolved
      reminderAt = resolved
      pendingConfirmation = null
    } else if (mode === '1h' || mode === '2h' || mode === '4h' || mode === 'custom') {
      const customDuration = mode === 'custom' ? parseReminderDuration(customValue ?? customReminderInput) : null
      const minutes =
        mode === 'custom'
          ? customDuration
            ? customDuration.amount * (customDuration.unit === 'days' ? 24 * 60 : customDuration.unit === 'hours' ? 60 : 1)
            : null
          : Number.parseInt(mode, 10) * 60

      if (!minutes) {
        return
      }

      reminderAt = addMinutes(new Date(), minutes).toISOString()
    }

    const task: Task = {
      id: crypto.randomUUID(),
      title: parsed.title,
      note: composer,
      label,
      projectId: null,
      status: 'pending',
      priority: 'medium',
      dueAt,
      reminderAt,
      reminderCadence,
      slackNotify: true,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
      lastReminderSentAt: null,
      pendingConfirmation,
    }

    setState((current) => ({
      ...current,
      tasks: [task, ...current.tasks],
    }))
    setComposer('')
    setCustomReminderInput('')
    setExpandedStickyTaskId(task.id)
  }

  const markDone = (taskId: string) => {
    updateTask(taskId, {
      status: 'done',
      completedAt: new Date().toISOString(),
      pendingConfirmation: null,
    })
  }

  const deleteTask = (taskId: string) => {
    setState((current) => {
      const remainingTasks = current.tasks.filter((task) => task.id !== taskId)
      const nextSelectedTaskId =
        current.selectedTaskId === taskId ? (remainingTasks[0]?.id ?? null) : current.selectedTaskId

      return {
        ...current,
        tasks: remainingTasks,
        selectedTaskId: nextSelectedTaskId,
      }
    })

    if (expandedStickyTaskId === taskId) {
      setExpandedStickyTaskId(null)
    }

    if (selectedTaskId === taskId) {
      setSelectedTaskId(null)
    }

    setStatus('Note deleted.')
  }

  const snooze = (taskId: string, minutes: number) => {
    const task = tasks.find((entry) => entry.id === taskId)
    if (!task) {
      return
    }

    const base = task.reminderAt ? new Date(task.reminderAt) : new Date()
    updateTask(taskId, {
      reminderAt: addMinutes(base, minutes).toISOString(),
      lastReminderSentAt: null,
    })
    setStatus(`Snoozed ${minutes}m.`)
  }

  const confirmTime = (taskId: string, choice: TimeConfirmation) => {
    const task = tasks.find((entry) => entry.id === taskId)
    if (!task?.pendingConfirmation) {
      return
    }

    const resolved = resolvePendingConfirmation(task.pendingConfirmation, choice)
    updateTask(taskId, {
      dueAt: resolved,
      reminderAt: resolved,
      pendingConfirmation: null,
    })
    setStatus(`Locked for ${choice}.`)
  }

  const applyReminderShortcut = (taskId: string, mode: '1h' | '2h' | '4h' | 'tomorrow' | 'task') => {
    const now = new Date()

    if (mode === 'task') {
      updateTask(taskId, {
        label: 'task',
        reminderCadence: 'every_2_hours',
        reminderAt: addMinutes(now, 120).toISOString(),
        lastReminderSentAt: null,
      })
      setStatus('Marked as task. Munshi will remind every 2h.')
      return
    }

    const reminderAt =
      mode === 'tomorrow' ? addMinutes(now, 24 * 60).toISOString() : addMinutes(now, Number.parseInt(mode, 10) * 60).toISOString()

    updateTask(taskId, {
      label: 'note',
      reminderCadence: 'none',
      reminderAt,
      lastReminderSentAt: null,
    })
    setStatus(
      mode === 'tomorrow'
        ? 'Reminder set for tomorrow.'
        : `Reminder set in ${mode}.`,
    )
  }

  const sendSlackTest = async () => {
    if (!settingsDraft.slackWebhookUrl) {
      setStatus('Add a Slack webhook first.')
      return
    }

    const result = await window.munshi?.sendSlackMessage({
      webhookUrl: settingsDraft.slackWebhookUrl,
      message: '*Munshi test*\nDashboard is connected.',
    })

    setStatus(result?.ok ? 'Slack test sent.' : result?.error ?? 'Slack test failed.')
  }

  const saveSettings = () => {
    setState((current) => ({
      ...current,
      settings: settingsDraft,
    }))
    setStatus('Settings saved.')
  }

  const togglePin = async () => {
    const result = await window.munshi?.toggleStickyPin()
    if (result) {
      setStickyPinned(result.pinned)
    }
  }

  const durationSuggestions = useMemo(() => getDurationSuggestions(customReminderInput), [customReminderInput])

  if (isStickyView) {
    return (
      <div className="sticky-shell">
        <div className="sticky-topbar">
          <div className="sticky-drag-handle" aria-hidden="true">
            <GripHorizontal size={16} />
            <span>drag note</span>
          </div>
          <div className="sticky-header-actions">
            <button className="sticky-icon-button" onClick={() => window.munshi?.openDashboard()} aria-label="Open dashboard">
              <LayoutDashboard size={16} />
            </button>
            <button className={`sticky-icon-button ${stickyPinned ? 'active' : ''}`} onClick={togglePin} aria-label="Toggle pin">
              <Pin size={16} />
            </button>
            <button className="sticky-icon-button" onClick={() => window.munshi?.minimizeSticky()} aria-label="Minimize sticky note">
              <Minus size={16} />
            </button>
            <button className="sticky-icon-button close" onClick={() => window.munshi?.closeSticky()} aria-label="Close sticky note">
              <X size={16} />
            </button>
          </div>
        </div>

        <textarea
          ref={composerRef}
          className="sticky-textarea"
          value={composer}
          onChange={(event) => setComposer(event.target.value)}
          onKeyDown={(event) => {
            if (event.metaKey || event.ctrlKey) {
              const lowerKey = event.key.toLowerCase()
              if (lowerKey === 'b') {
                event.preventDefault()
                applyComposerFormatting('bold')
                return
              }
              if (lowerKey === 'i') {
                event.preventDefault()
                applyComposerFormatting('italic')
                return
              }
            }
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              captureTask()
            }
          }}
          placeholder="Write anything here...

Ctrl/Cmd + Enter saves it."
        />

        <div className="sticky-formatbar">
          <button className="sticky-format-button" onClick={() => applyComposerFormatting('bold')} aria-label="Bold">
            <Bold size={14} />
          </button>
          <button className="sticky-format-button" onClick={() => applyComposerFormatting('italic')} aria-label="Italic">
            <Italic size={14} />
          </button>
          <button className="sticky-format-button" onClick={() => applyComposerFormatting('bullet')} aria-label="Bullet list">
            <List size={14} />
          </button>
        </div>

        {composerNeedsSuggestionPills && (
          <section className="composer-pill-bar">
            {parsedComposer.pendingConfirmation ? (
              <>
                <button className="composer-pill" onClick={() => captureTask('subha')}>Subha</button>
                <button className="composer-pill" onClick={() => captureTask('shaam')}>Shaam</button>
              </>
            ) : (
              <>
                <button className="composer-pill" onClick={() => captureTask('1h')}>1h</button>
                <button className="composer-pill" onClick={() => captureTask('2h')}>2h</button>
                <button className="composer-pill" onClick={() => captureTask('4h')}>4h</button>
                <div className="composer-search-wrap">
                  <input
                    className="composer-search-input"
                    value={customReminderInput}
                    onChange={(event) => setCustomReminderInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        captureTask('custom')
                      }
                    }}
                    placeholder="More time"
                  />
                  {durationSuggestions.length > 0 && (
                    <div className="composer-search-menu">
                      {durationSuggestions.map((suggestion) => (
                        <button
                          key={suggestion}
                          className="composer-search-option"
                          onClick={() => {
                            setCustomReminderInput(suggestion)
                            captureTask('custom', suggestion)
                          }}
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}

        {activeTasks.length > 0 && (
          <section className="sticky-task-strip">
            <div className="sticky-task-strip-head">
              <p className="eyebrow">active tasks</p>
              <span>{activeTasks.length} open</span>
            </div>
            <div className="sticky-task-list">
              {activeTasks.map((task) => {
                const expanded = expandedStickyTaskId === task.id
                return (
                  <article key={task.id} className={`sticky-task-item ${expanded ? 'expanded' : ''}`}>
                    <div className="sticky-task-line">
                      <div className="sticky-task-line-copy">
                        <strong>{task.title}</strong>
                        <span>{task.label === 'task' ? 'task' : formatDateTime(task.reminderAt ?? task.dueAt, state.settings.preferredTimeFormat)}</span>
                      </div>
                      <div className="sticky-task-line-actions">
                        <button
                          className="sticky-task-line-icon"
                          onClick={() => markDone(task.id)}
                          aria-label="Mark task done"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          className="sticky-task-line-icon"
                          onClick={() => setExpandedStickyTaskId(expanded ? null : task.id)}
                          aria-label={expanded ? 'Collapse task details' : 'Expand task details'}
                        >
                          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="sticky-task-detail">
                        {task.note ? <NoteContent note={task.note} className="rich-note-content" /> : <p>No extra note yet.</p>}
                        <div className="sticky-task-actions">
                          {task.pendingConfirmation && (
                            <>
                              <button onClick={() => confirmTime(task.id, 'subha')}>Subha</button>
                              <button onClick={() => confirmTime(task.id, 'shaam')}>Shaam</button>
                            </>
                          )}
                          {isUntimedTask(task) && (
                            <>
                              <select
                                className="sticky-inline-select"
                                defaultValue="none"
                                onChange={(event) => {
                                  const value = event.target.value as 'none' | '1h' | '2h' | '4h' | 'tomorrow'
                                  if (value !== 'none') {
                                    applyReminderShortcut(task.id, value)
                                    event.currentTarget.value = 'none'
                                  }
                                }}
                              >
                                <option value="none">Set reminder</option>
                                <option value="1h">1 hour</option>
                                <option value="2h">2 hours</option>
                                <option value="4h">4 hours</option>
                                <option value="tomorrow">Tomorrow</option>
                              </select>
                            </>
                          )}
                          <button onClick={() => snooze(task.id, 10)}>+10m</button>
                          <button onClick={() => snooze(task.id, 60)}>+1h</button>
                          <button className="inline-icon-button danger" onClick={() => deleteTask(task.id)} aria-label="Delete note">
                            <Trash2 size={22} />
                          </button>
                          <button onClick={() => markDone(task.id)}>Done</button>
                        </div>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </section>
        )}
      </div>
    )
  }

  return (
    <div className="dashboard-shell">
      <header className="dashboard-header">
        <div className="dashboard-header-copy">
          <p className="eyebrow">munshi dashboard</p>
          <h1>Munshi sab sambhal lega.</h1>
          <p className="dashboard-subtitle">A clean board for reminders, completed notes, and the settings that keep delivery reliable.</p>
        </div>
      </header>

      {status && <div className="dashboard-status">{status}</div>}

      <section className={`dashboard-layout section-${selectedSection}`}>
        <aside className="dashboard-sidebar">
          <div className="sidebar-brand">
            <div className="brand-orb">M</div>
            <div>
              <p className="eyebrow">sidebar</p>
              <strong>Workspace</strong>
            </div>
          </div>

          <nav className="sidebar-nav">
            <button className={`sidebar-link ${selectedSection === 'tasks' ? 'active' : ''}`} onClick={() => setSelectedSection('tasks')}>
              <StickyNote size={16} />
              Active Notes
            </button>
            <button className={`sidebar-link ${selectedSection === 'completed' ? 'active' : ''}`} onClick={() => setSelectedSection('completed')}>
              <Check size={16} />
              Completed
            </button>
            <button className={`sidebar-link ${selectedSection === 'settings' ? 'active' : ''}`} onClick={() => setSelectedSection('settings')}>
              <Settings2 size={16} />
              Settings
            </button>
          </nav>

          <div className="sidebar-card">
            <p className="eyebrow">overview</p>
            <div className="sidebar-stats">
              <div>
                <strong>{activeTasks.length}</strong>
                <span>active</span>
              </div>
              <div>
                <strong>{overdueTasks.length}</strong>
                <span>overdue</span>
              </div>
              <div>
                <strong>{doneTasks.length}</strong>
                <span>done</span>
              </div>
            </div>
          </div>
        </aside>

        {selectedSection === 'tasks' && (
          <>
            <main className="keep-board">
              <div className="board-head">
                <div>
                  <p className="eyebrow">board</p>
                  <h3>Active notes</h3>
                </div>
                <span className="panel-badge">{activeTasks.length} open</span>
              </div>

              <div className="keep-grid">
                {activeTasks.map((task, index) => (
                  <button
                    key={task.id}
                    className={`keep-card ${selectedTask?.id === task.id ? 'selected' : ''} card-${index % 4}`}
                    onClick={() => setSelectedTaskId(task.id)}
                  >
                    <strong>{task.title}</strong>
                    <NoteContent note={task.note} className="keep-note-content" />
                    <div className="keep-meta">
                      <span>{formatDateTime(task.reminderAt ?? task.dueAt, state.settings.preferredTimeFormat)}</span>
                      {task.pendingConfirmation && <em>needs confirmation</em>}
                    </div>
                  </button>
                ))}
              </div>
            </main>

            <aside className="task-detail-panel focus-panel">
              {selectedTask ? (
                <>
                  <div className="detail-head">
                    <div>
                      <p className="eyebrow">selected note</p>
                      <h3>{selectedTask.title}</h3>
                    </div>
                    <button className="icon-button" onClick={() => markDone(selectedTask.id)} aria-label="Mark done">
                      <Check size={16} />
                    </button>
                  </div>

                  <div className="detail-card">
                    <span>Original note</span>
                    <NoteContent note={selectedTask.note} className="rich-note-content" />
                  </div>
                  <div className="detail-card">
                    <span>Due</span>
                    <p>{formatDateTime(selectedTask.dueAt, state.settings.preferredTimeFormat)}</p>
                  </div>
                    <div className="detail-card">
                    <span>Label</span>
                    <p>{selectedTask.label}</p>
                  </div>
                  <div className="detail-card">
                    <span>Reminder</span>
                    <p>{formatDateTime(selectedTask.reminderAt, state.settings.preferredTimeFormat)}</p>
                    <p>{cadenceLabel(selectedTask.reminderCadence)}</p>
                  </div>

                  {selectedTask.pendingConfirmation && (
                    <div className="confirm-box">
                      <span>Confirm {selectedTask.pendingConfirmation.sourceText}</span>
                      <div className="row-actions">
                        <button onClick={() => confirmTime(selectedTask.id, 'subha')}>Subha</button>
                        <button onClick={() => confirmTime(selectedTask.id, 'shaam')}>Shaam</button>
                      </div>
                    </div>
                  )}

                  <div className="row-actions">
                    {isUntimedTask(selectedTask) && (
                      <>
                        <select
                          className="inline-select"
                          defaultValue="none"
                          onChange={(event) => {
                            const value = event.target.value as 'none' | '1h' | '2h' | '4h' | 'tomorrow'
                            if (value !== 'none') {
                              applyReminderShortcut(selectedTask.id, value)
                              event.currentTarget.value = 'none'
                            }
                          }}
                        >
                          <option value="none">Choose reminder</option>
                          <option value="1h">Remind in 1h</option>
                          <option value="2h">Remind in 2h</option>
                          <option value="4h">Remind in 4h</option>
                          <option value="tomorrow">Remind tomorrow</option>
                        </select>
                      </>
                    )}
                    <button onClick={() => snooze(selectedTask.id, 10)}>Snooze 10m</button>
                    <button onClick={() => snooze(selectedTask.id, 60)}>Snooze 1h</button>
                    <button className="inline-icon-button danger" onClick={() => deleteTask(selectedTask.id)} aria-label="Delete note">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </>
              ) : (
                <p className="empty-copy">No note selected.</p>
              )}
            </aside>
          </>
        )}

        {selectedSection === 'completed' && (
          <main className="completed-board">
            <div className="board-head">
              <div>
                <p className="eyebrow">archive</p>
                <h3>Completed notes</h3>
              </div>
              <span className="panel-badge">{doneTasks.length} done</span>
            </div>

            <div className="section-intro">
              <p>Everything you have already closed out, in one clean lane.</p>
            </div>

            <div className="keep-grid">
              {doneTasks.map((task, index) => (
                <article key={task.id} className={`keep-card completed card-${index % 4}`}>
                  <div className="completed-card-head">
                    <strong>{task.title}</strong>
                    <button className="completed-delete-button" onClick={() => deleteTask(task.id)} aria-label="Delete completed note">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <NoteContent note={task.note} className="keep-note-content" />
                  <div className="keep-meta">
                    <span>{formatDateTime(task.completedAt, state.settings.preferredTimeFormat)}</span>
                  </div>
                </article>
              ))}
            </div>
          </main>
        )}

        {selectedSection === 'settings' && (
          <main className="settings-board">
            <div className="board-head">
              <div>
                <p className="eyebrow">configuration</p>
                <h3>Settings</h3>
              </div>
              <span className="panel-badge">Slack-first</span>
            </div>

            <div className="section-intro">
              <p>One place to control delivery, timing, and how loud Munshi should be.</p>
            </div>

            <section className="settings-panel">
              <div className="settings-panel-grid">
                <div className="settings-column">
                  <div className="settings-block">
                    <p className="eyebrow">delivery</p>
                    <h3>Slack configuration</h3>
                    <label className="input-block">
                      <span>Incoming webhook URL</span>
                      <input
                        value={settingsDraft.slackWebhookUrl}
                        onChange={(event) =>
                          setSettingsDraft((current) => ({
                            ...current,
                            slackWebhookUrl: event.target.value,
                          }))
                        }
                        placeholder="https://hooks.slack.com/services/..."
                      />
                    </label>
                    <p className="settings-help">Save this first. The sticky window will pick it up automatically after it is persisted.</p>
                  </div>

                  <div className="settings-block">
                    <p className="eyebrow">desktop</p>
                    <h3>Local notification</h3>
                    <label className="toggle-row">
                      <div>
                        <span>Desktop notifications</span>
                        <p className="settings-help compact">Optional local notification alongside Slack reminders.</p>
                      </div>
                      <button
                        type="button"
                        className={`toggle-button ${settingsDraft.desktopNotifications ? 'active' : ''}`}
                        onClick={() =>
                          setSettingsDraft((current) => ({
                            ...current,
                            desktopNotifications: !current.desktopNotifications,
                          }))
                        }
                        aria-pressed={settingsDraft.desktopNotifications}
                        aria-label="Toggle desktop notifications"
                      >
                        <span />
                      </button>
                    </label>
                  </div>
                </div>

                <div className="settings-column">
                  <div className="settings-block">
                    <p className="eyebrow">preferences</p>
                    <h3>Time and workday</h3>
                    <div className="settings-grid">
                      <label className="input-block">
                        <span>Time format</span>
                        <select
                          value={settingsDraft.preferredTimeFormat}
                          onChange={(event) =>
                            setSettingsDraft((current) => ({
                              ...current,
                              preferredTimeFormat: event.target.value as typeof DEFAULT_SETTINGS.preferredTimeFormat,
                            }))
                          }
                        >
                          <option value="24h">24-hour</option>
                          <option value="12h">12-hour</option>
                        </select>
                      </label>

                      <label className="input-block">
                        <span>Active start</span>
                        <input
                          type="time"
                          value={settingsDraft.activeHoursStart}
                          onChange={(event) =>
                            setSettingsDraft((current) => ({
                              ...current,
                              activeHoursStart: event.target.value,
                            }))
                          }
                        />
                      </label>

                      <label className="input-block">
                        <span>Active end</span>
                        <input
                          type="time"
                          value={settingsDraft.activeHoursEnd}
                          onChange={(event) =>
                            setSettingsDraft((current) => ({
                              ...current,
                              activeHoursEnd: event.target.value,
                            }))
                          }
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              <div className="settings-footer">
                <button className="settings-save" onClick={saveSettings}>
                  Save settings
                </button>
                <button className="settings-test" onClick={sendSlackTest}>
                  <Send size={16} />
                  Send Slack test
                </button>
              </div>
            </section>
          </main>
        )}
      </section>
    </div>
  )
}

export default App
