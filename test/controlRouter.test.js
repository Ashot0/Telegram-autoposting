const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('../test-support/request.cjs');
const createControlRouter = require('../src/server/controlRouter');
const { setPaused } = require('../src/managers/pauseManager');
const mongoose = require('mongoose');

test('control API authenticates and serves status, metrics, logs and commands', async (t) => {
	let ready = false;
	const app = express();
	app.use(express.json());
	app.use('/api/control', createControlRouter('test-secret', {
		getBotReady: () => ready,
		getNextRun: () => null,
		sendNext: async () => ({ status: 'empty' }),
	}));
	t.after(() => {
		setPaused(false);
	});
	const base = '/api/control';
	const call = async (path, options = {}) => request(app, `${base}${path}`, {
		...options,
		headers: { Authorization: 'Bearer test-secret', ...options.headers },
	});

	assert.equal((await request(app, `${base}/status`)).status, 401);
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

test('remote commands use the supplied control token and execute when bot and database are ready', async (t) => {
	const previousReadyState = mongoose.connection.readyState;
	mongoose.connection.readyState = 1;
	let sends = 0;
	t.after(() => { mongoose.connection.readyState = previousReadyState; setPaused(false); });
	const app = express();
	app.use(express.json());
	app.use('/api/control', createControlRouter('remote-host-token', {
		getBotReady: () => true, getNextRun: () => null,
		bot: { telegram: { sendMessage: async () => ({ message_id: 1 }), editMessageText: async () => {} } },
		sendNext: async () => { sends++; return { status: 'sent' }; },
	}));
	const call = (path, body) => request(app, `/api/control${path}`, { method: 'POST',
		headers: { Authorization: 'Bearer remote-host-token', 'Content-Type': 'application/json' },
		body: body && JSON.stringify(body) });
	assert.equal((await request(app, '/api/control/send-next', {
		method: 'POST', headers: { Authorization: 'Bearer old-local-token' },
	})).status, 401);
	assert.equal(sends, 0);
	assert.deepEqual(await (await call('/send-next')).json(), { status: 'sent' });
	assert.equal(sends, 1);
	assert.deepEqual(await (await call('/pause', { paused: true })).json(), { paused: true });
	assert.deepEqual(await (await call('/pause', { paused: false })).json(), { paused: false });
});
