const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const QueueTask = require('../src/models/QueueTask');
const createControlRouter = require('../src/server/controlRouter');

test('queue preview serves only authenticated stored images without exposing the bot token', async (t) => {
	const originalReadyState = mongoose.connection.readyState;
	const originalFindOne = QueueTask.findOne;
	const originalFind = QueueTask.find;
	const originalFetch = global.fetch;
	const requested = [];
	mongoose.connection.readyState = 1;
	QueueTask.findOne = () => ({ lean: async () => ({ media: [
		{ type: 'photo', media: 'photo-id', thumbnail: 'small-photo-id' },
		{ type: 'video', media: 'video-id', thumbnail: 'video-thumb-id' },
		{ type: 'video', media: 'large-video-id' },
	] }) });
	QueueTask.find = () => ({ sort: () => ({ limit: () => ({ lean: async () => [{
		_id: 'a'.repeat(24), createdAt: new Date(), status: 'pending',
		media: [{ type: 'video', media: 'video-id', thumbnail: 'video-thumb-id', fileName: 'clip.mp4' }],
	}] }) }) });
	global.fetch = (input, options) => {
		if (String(input).startsWith('https://api.telegram.org/file/')) {
			return Promise.resolve(new Response(Buffer.from([255, 216, 255]), { headers: { 'content-type': 'image/jpeg' } }));
		}
		return originalFetch(input, options);
	};
	const app = express();
	app.use('/api/control', createControlRouter('control-secret', {
		getBotReady: () => true,
		bot: { telegram: { getFileLink: async (fileId) => {
			requested.push(fileId);
			return new URL(`https://api.telegram.org/file/botTELEGRAM_SECRET/${fileId}.jpg`);
		} } },
	}));
	const server = await new Promise((resolve) => {
		const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
	});
	t.after(() => {
		server.close();
		mongoose.connection.readyState = originalReadyState;
		QueueTask.findOne = originalFindOne;
		QueueTask.find = originalFind;
		global.fetch = originalFetch;
	});
	const base = `http://127.0.0.1:${server.address().port}/api/control/queue/${'a'.repeat(24)}/media`;
	const call = (index, token = 'control-secret') => fetch(`${base}/${index}/preview`, { headers: { Authorization: `Bearer ${token}` } });

	assert.equal((await call(0, 'wrong')).status, 401);
	assert.equal((await call('bad')).status, 400);
	const queue = await (await fetch(`http://127.0.0.1:${server.address().port}/api/control/queue`, {
		headers: { Authorization: 'Bearer control-secret' },
	})).json();
	assert.equal(queue.tasks[0].items[0].fileName, 'clip.mp4');
	assert.equal(queue.tasks[0].items[0].preview, true);
	assert.equal(JSON.stringify(queue).includes('video-thumb-id'), false);
	const photo = await call(0);
	assert.equal(photo.status, 200);
	assert.equal(photo.headers.get('content-type'), 'image/jpeg');
	assert.deepEqual(Buffer.from(await photo.arrayBuffer()), Buffer.from([255, 216, 255]));
	assert.equal((await call(1)).status, 200);
	assert.equal((await call(2)).status, 404);
	assert.deepEqual(requested, ['small-photo-id', 'video-thumb-id']);
});
