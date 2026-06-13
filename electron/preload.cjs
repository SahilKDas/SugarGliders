const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sugarDesktop", {
  getPlatform: () => ipcRenderer.invoke("app:get-platform")
});
