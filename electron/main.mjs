import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const isDev = !app.isPackaged

/** @type {BrowserWindow | null} */
let stickyWindow = null
/** @type {BrowserWindow | null} */
let dashboardWindow = null
let stickyPinned = false

function buildAppUrl(view) {
  if (isDev) {
    return `http://127.0.0.1:5173/?view=${view}`
  }

  return join(process.cwd(), 'dist', 'index.html')
}

async function loadView(windowRef, view) {
  if (isDev) {
    await windowRef.loadURL(buildAppUrl(view))
  } else {
    await windowRef.loadFile(buildAppUrl(view), {
      search: `view=${view}`,
    })
  }
}

function wireExternalLinks(windowRef) {
  windowRef.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

async function createStickyWindow() {
  stickyWindow = new BrowserWindow({
    title: 'Munshi Sticky',
    width: 420,
    height: 520,
    minWidth: 360,
    minHeight: 420,
    backgroundColor: '#090c14',
    autoHideMenuBar: true,
    frame: false,
    titleBarStyle: 'hidden',
    alwaysOnTop: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  await loadView(stickyWindow, 'sticky')
  wireExternalLinks(stickyWindow)

  stickyWindow.on('closed', () => {
    stickyWindow = null
  })
}

async function createDashboardWindow() {
  dashboardWindow = new BrowserWindow({
    title: 'Munshi Dashboard',
    width: 1240,
    height: 860,
    minWidth: 980,
    minHeight: 700,
    backgroundColor: '#090c14',
    autoHideMenuBar: true,
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  await loadView(dashboardWindow, 'dashboard')
  wireExternalLinks(dashboardWindow)

  dashboardWindow.on('closed', () => {
    dashboardWindow = null
  })
}

ipcMain.handle('window:open-dashboard', async () => {
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.show()
    dashboardWindow.focus()
    return
  }

  await createDashboardWindow()
})

ipcMain.handle('window:minimize-sticky', () => {
  if (stickyWindow && !stickyWindow.isDestroyed()) {
    stickyWindow.minimize()
  }
})

ipcMain.handle('window:close-sticky', () => {
  if (stickyWindow && !stickyWindow.isDestroyed()) {
    stickyWindow.close()
  }
})

ipcMain.handle('window:toggle-sticky-pin', () => {
  stickyPinned = !stickyPinned
  if (stickyWindow && !stickyWindow.isDestroyed()) {
    stickyWindow.setAlwaysOnTop(stickyPinned, stickyPinned ? 'floating' : 'normal')
  }
  return { pinned: stickyPinned }
})

ipcMain.handle('window:get-sticky-pin-state', () => {
  return { pinned: stickyPinned }
})

ipcMain.handle('slack:send', async (_event, payload) => {
  const { webhookUrl, message } = payload ?? {}

  if (!webhookUrl || !message) {
    return { ok: false, error: 'Missing webhook URL or message.' }
  }

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: message }),
    })

    if (!response.ok) {
      const body = await response.text()
      return { ok: false, error: `Slack returned ${response.status}: ${body || 'Unknown error'}` }
    }

    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Slack request failed.',
    }
  }
})

app.whenReady().then(async () => {
  await createStickyWindow()

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createStickyWindow()
    } else if (stickyWindow) {
      stickyWindow.show()
      stickyWindow.focus()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
