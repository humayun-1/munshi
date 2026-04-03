/// <reference types="vite/client" />

interface SlackBridgePayload {
  webhookUrl: string
  message: string
}

interface SlackBridgeResult {
  ok: boolean
  error?: string
}

interface Window {
  munshi?: {
    openDashboard: () => Promise<void>
    minimizeSticky: () => Promise<void>
    closeSticky: () => Promise<void>
    toggleStickyPin: () => Promise<{ pinned: boolean }>
    getStickyPinState: () => Promise<{ pinned: boolean }>
    sendSlackMessage: (payload: SlackBridgePayload) => Promise<SlackBridgeResult>
  }
}
