const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('munshi', {
  openDashboard: async () => ipcRenderer.invoke('window:open-dashboard'),
  minimizeSticky: async () => ipcRenderer.invoke('window:minimize-sticky'),
  closeSticky: async () => ipcRenderer.invoke('window:close-sticky'),
  toggleStickyPin: async () => ipcRenderer.invoke('window:toggle-sticky-pin'),
  getStickyPinState: async () => ipcRenderer.invoke('window:get-sticky-pin-state'),
  sendSlackMessage: async (payload) => ipcRenderer.invoke('slack:send', payload),
})
