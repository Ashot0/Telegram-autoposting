const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('botControl', {
	updatePost: (collection, id, changes) => ipcRenderer.invoke('control:edit', collection, id, changes),
	deletePost: (collection, id) => ipcRenderer.invoke('control:delete', collection, id),
	uploadFiles: (remaining) => ipcRenderer.invoke('control:upload', remaining),
	connect: (address, token) => ipcRenderer.invoke('control:connect', address, token),
	restore: () => ipcRenderer.invoke('control:restore'),
	disconnect: () => ipcRenderer.invoke('control:disconnect'),
	profile: () => ipcRenderer.invoke('control:profile'),
	preview: (taskId, index, collection = 'queue') => ipcRenderer.invoke('control:preview', taskId, index, collection),
	image: (taskId, index, collection = 'queue') => ipcRenderer.invoke('control:preview', taskId, index, collection, true),
	video: (taskId, index, collection = 'queue') => ipcRenderer.invoke('control:video', taskId, index, collection),
	call: (action, value) => ipcRenderer.invoke('control:call', action, value),
});
