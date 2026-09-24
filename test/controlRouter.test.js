const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const createControlRouter = require('../src/server/controlRouter');
const { setPaused } = require('../src/managers/pauseManager');

test('control API authenticates and serves status, metrics, logs and commands', async (t) => {
	let ready = false;
	const app = express();
	app.use(express.json());
	app.use('/api/control', createControlRouter('test-secret', {
		getBotReady: () => ready,
		getNextRun: () => null,
		sendNext: async () => ({ status: 'empty' }),
	}));
	const server = await new Promise((resolve) => {
		const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
	});
	t.after(() => {
		setPaused(false);
		server.close();
	});
	const base = `http://127.0.0.1:${server.address().port}/api/control`;
	const call = async (path, options = {}) => fetch(`${base}${path}`, {
		...options,
		headers: { Authorization: 'Bearer test-secret', ...options.headers },
	});

	assert.equal((await fetch(`${base}/status`)).status, 401);
	assert.equal((await call('/status', { headers: { Authorization: 'Bearer wrong' } })).status, 401);
	const status = await (await call('/status')).json();
	assert.equal(status.botReady, false);
	assert.equal(status.databaseConnected, false);
	assert.equal((await (await call('/metrics')).json()).rssBytes > 0, true);
	assert.equal((await call('/database')).status, 503);
	assert.equal((await call('/queue')).status, 503);
	assert.deepEqual((await (await call('/logs')).json()).entries, []);
	assert.equal((await call('/logs?after=-1')).status, 400);
	assert.equal((await call('/queue/invalid', { method: 'DELETE' })).status, 400);
	assert.equal((await call('/send-next', { method: 'POST' })).status, 503);
	assert.equal((await call('/pause', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 400);
	const pause = await call('/pause', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"paused":true}' });
	assert.equal((await pause.json()).paused, true);
	ready = true;
	assert.equal((await call('/send-next', { method: 'POST' })).status, 503);
	const profile = await (await call('/profile', { method: 'POST' })).json();
	assert.equal(Array.isArray(profile.nodes), true);
});
