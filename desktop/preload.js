const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('botControl', {
	connect: (address, token) => ipcRenderer.invoke('control:connect', address, token),
	restore: () => ipcRenderer.invoke('control:restore'),
	disconnect: () => ipcRenderer.invoke('control:disconnect'),
	profile: () => ipcRenderer.invoke('control:profile'),
	preview: (taskId, index) => ipcRenderer.invoke('control:preview', taskId, index),
	video: (taskId, index) => ipcRenderer.invoke('control:video', taskId, index),
	call: (action, value) => ipcRenderer.invoke('control:call', action, value),
});
