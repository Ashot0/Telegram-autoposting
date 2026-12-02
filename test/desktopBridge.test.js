const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

test('desktop preload and main request scheduled full images and route edits to the correct collection', async (t) => {
	const handlers = new Map(), calls = [];
	let failPhoto = false, bridge;
	t.mock.method(global, 'fetch', async (url, options) => {
		calls.push([url, options]);
		if (String(url).includes('/preview')) return failPhoto
			? new Response(JSON.stringify({ error: 'Missing stored file' }), { status: 404 })
			: new Response(Buffer.from([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } });
		return new Response(JSON.stringify({ botReady: true, updated: true, deleted: true }));
	});
	class BrowserWindow {
		constructor() { this.webContents = { setWindowOpenHandler() {}, on() {} }; }
		loadFile() {}
	}
	loadModule('desktop/main.js', {
		electron: { BrowserWindow, app: { whenReady: () => Promise.resolve(), getPath: () => 'memory', on() {} },
			ipcMain: { handle: (name, handler) => handlers.set(name, handler) } },
		'./sessionStore': () => ({ save: async () => {}, clear: async () => {}, load: async () => null }),
	});
	loadModule('desktop/preload.js', { electron: {
		contextBridge: { exposeInMainWorld: (_name, value) => { bridge = value; } },
		ipcRenderer: { invoke: async (name, ...args) => handlers.get(name)({}, ...args) },
	} });
	await Promise.resolve();
	await bridge.connect('https://control.invalid', 'secret');
	const id = 'a'.repeat(24);
	assert.equal(await bridge.image(id, 0, 'scheduled'), 'data:image/jpeg;base64,AQID');
	assert.equal(calls[1][0], `https://control.invalid/api/control/scheduled/${id}/media/0/preview?full=1`);
	assert.equal(calls[1][1].headers.Authorization, 'Bearer secret');
	await bridge.updatePost('scheduled', id, { editVersion: 0, items: [] });
	assert.equal(calls[2][1].method, 'PATCH');
	await bridge.deletePost('scheduled', id);
	assert.equal(calls[3][1].method, 'DELETE');
	assert.equal(calls[3][0], `https://control.invalid/api/control/scheduled/${id}`);
	failPhoto = true;
	await assert.rejects(bridge.image(id, 0, 'scheduled'), /Missing stored file/);
	await assert.rejects(bridge.deletePost('other', id));
});
