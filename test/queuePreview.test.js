const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('../test-support/request.cjs');
const mongoose = require('mongoose');
const QueueTask = require('../src/models/QueueTask');
const ScheduledMessage = require('../src/models/ScheduledMessage');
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
	t.after(() => {
		mongoose.connection.readyState = originalReadyState;
		QueueTask.findOne = originalFindOne;
		QueueTask.find = originalFind;
		global.fetch = originalFetch;
	});
	const base = `/api/control/queue/${'a'.repeat(24)}/media`;
	const call = (index, token = 'control-secret') => request(app, `${base}/${index}/preview`, { headers: { Authorization: `Bearer ${token}` } });

	assert.equal((await call(0, 'wrong')).status, 401);
	assert.equal((await call('bad')).status, 400);
	const queue = await (await request(app, '/api/control/queue', {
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

test('queue and scheduled photos are recognized by bytes when file URLs and MIME headers omit the image format', async (t) => {
	const previous = mongoose.connection.readyState;
	mongoose.connection.readyState = 1;
	t.after(() => { mongoose.connection.readyState = previous; });
	const media = [{ type: 'photo', media: 'full-photo-id', thumbnail: 'thumbnail-id' }];
	t.mock.method(QueueTask, 'findOne', () => ({ lean: async () => ({ media }) }));
	t.mock.method(ScheduledMessage, 'findOne', () => ({ lean: async () => ({ messageData: { media } }) }));
	let bytes, mime, size;
	t.mock.method(global, 'fetch', async () => {
		const headers = {};
		if (mime) headers['content-type'] = mime;
		if (size) headers['content-length'] = size;
		return new Response(new ReadableStream({ start(controller) {
			controller.enqueue(bytes.subarray(0, 2)); controller.enqueue(bytes.subarray(2)); controller.close();
		} }), { headers });
	});
	const app = express();
	app.use('/api/control', createControlRouter('secret', { bot: { telegram: {
		getFileLink: async () => new URL('https://api.telegram.org/file/botSECRET/download'),
	} } }));
	const samples = [
		{ bytes: Buffer.from([255, 216, 255, 224]), mime: 'application/octet-stream', expected: 'image/jpeg' },
		{ bytes: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), mime: undefined, expected: 'image/png' },
		{ bytes: Buffer.from('GIF89a'), mime: 'binary/octet-stream', expected: 'image/gif' },
		{ bytes: Buffer.from('RIFF1234WEBP'), mime: 'application/octet-stream', expected: 'image/webp' },
		{ bytes: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), mime: 'image/jpeg', expected: 'image/png' },
	];
	for (const collection of ['queue', 'scheduled']) {
		const url = `/api/control/${collection}/${'a'.repeat(24)}/media/0/preview`;
		const call = (full) => request(app, `${url}${full ? '?full=1' : ''}`, { headers: { Authorization: 'Bearer secret' } });
		for (const sample of samples) {
			bytes = sample.bytes; mime = sample.mime; size = undefined;
			for (const full of [false, true]) {
				const result = await call(full);
				assert.equal(result.status, 200);
				assert.equal(result.headers.get('content-type'), sample.expected);
				assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
				assert.deepEqual(Buffer.from(await result.arrayBuffer()), bytes);
			}
		}
		bytes = Buffer.from('<html>not an image</html>'); mime = 'application/octet-stream';
		assert.equal((await call(true)).status, 415);
		bytes = Buffer.from([255, 216, 255]); size = String(21 * 1024 * 1024);
		assert.equal((await call(true)).status, 413);
	}
});
