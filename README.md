# Munshi

Munshi is a sticky-note-first desktop task app built with Electron, React, and TypeScript. It is focused on fast personal capture, Slack-first reminders, a compact sticky view, and a small secondary dashboard for due, overdue, and completed work.

## Implemented MVP

- Sticky-note primary surface with quick add
- Secondary dashboard for overview, projects, completed tasks, and settings
- Local-first persistence in browser storage
- Slack reminder delivery through an Electron bridge using an incoming webhook
- Optional desktop notifications
- Reminder cadence support: once, hourly, every 2 hours, daily
- English parsing via `chrono-node`
- Lightweight Roman Urdu parsing for curated phrases such as `4 bjy`, `kal 3 bjy`, `aj raat`, and `2 ghnty bad`
- Ambiguous time confirmation with inline `Subha` and `Shaam` actions

## Run locally

```bash
npm install
npm run dev
```

The dev command starts Vite and launches Electron against the local dev server.

## Verify

```bash
npm run build
npm run test
npm run lint
```

## Package

```bash
npm run dist
```

`electron-builder` is configured for Windows and Linux targets.

## Slack setup

1. Create a Slack incoming webhook for the workspace or channel you want reminders in.
2. Open Munshi settings.
3. Paste the webhook URL into `Slack incoming webhook`.
4. Use `Send Slack test` to verify delivery.

## Notes

- The current MVP persists data in local storage. If you want stronger desktop persistence later, move this into the Electron main process or a local database.
- Tauri was not used here because the current environment does not have Rust installed.
