const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const ScheduledMessage = require('../src/models/ScheduledMessage');
const createControlRouter = require('../src/server/controlRouter');
const request = require('../test-support/request.cjs');

test('scheduled queue exposes content, dates, statuses and protected media for new and legacy records', async (t) => {
	const previousState = mongoose.connection.readyState;
	mongoose.connection.readyState = 1;
	t.after(() => { mongoose.connection.readyState = previousState; });
	const albumId = 'a'.repeat(24);
	const photoId = 'b'.repeat(24);
	const records = [
		{ _id: albumId, sendDate: new Date('2099-01-01'), status: 'pending', messageData: {
			chatId: 123, media: [{ type: 'photo', media: 'album-photo-secret', caption: 'Альбом', messageId: 1 },
				{ type: 'video', media: 'album-video-secret', thumbnail: 'video-thumb', messageId: 2 }],
		} },
		{ _id: photoId, sendDate: new Date('2099-01-02'), status: 'failed', messageData: {
			type: 'photo', fileId: 'full-photo-secret', thumbnail: 'photo-thumb', content: 'Подпись', fileName: 'image.jpg',
		} },
		{ _id: 'c'.repeat(24), messageData: { isText: true, content: 'Текст '.repeat(100) } },
		{ _id: 'd'.repeat(24), messageData: { content: 'Старое медиа без сохранённого file_id' } },
	];
	t.mock.method(ScheduledMessage, 'find', (filter) => {
		assert.deepEqual(filter, { status: { $ne: 'sent' } });
		return { sort: (order) => {
			assert.deepEqual(order, { sendDate: 1, _id: 1 });
			return { limit: (limit) => {
				assert.equal(limit, 100);
				return { lean: async () => records };
			} };
		} };
	});
	t.mock.method(ScheduledMessage, 'countDocuments', async (filter) => {
		assert.deepEqual(filter, { status: { $ne: 'sent' } });
		return 105;
	});
	t.mock.method(ScheduledMessage, 'findOne', (filter) => {
		assert.equal(filter.status.$ne, 'sent');
		return { lean: async () => records.find((record) => record._id === filter._id) };
	});
	const files = [];
	t.mock.method(global, 'fetch', async (url, options) => {
		assert.equal(options.redirect, 'error');
		return new Response(Buffer.from([1, 2, 3]), { headers: { 'content-type': String(url).endsWith('.mp4') ? 'video/mp4' : 'image/jpeg' } });
	});
	const app = express();
	app.use('/api/control', createControlRouter('scheduled-token', { bot: { telegram: {
		getFileLink: async (id) => {
			files.push(id);
			return new URL(`https://api.telegram.org/file/botSECRET/${id}.${id.includes('video-secret') ? 'mp4' : 'jpg'}`);
		},
	} } }));
	const call = (path, token = 'scheduled-token') => request(app, `/api/control${path}`, { headers: { Authorization: `Bearer ${token}` } });
	assert.equal((await call('/scheduled', 'wrong')).status, 401);
	const result = await (await call('/scheduled')).json();
	assert.equal(result.total, 105);
	assert.equal(result.tasks.length, 4);
	assert.equal(result.tasks[0].sendDate, '2099-01-01T00:00:00.000Z');
	assert.deepEqual(result.tasks[0].items.map((item) => item.type), ['photo', 'video']);
	assert.equal(result.tasks[1].status, 'failed');
	assert.equal(result.tasks[1].items[0].preview, true);
	assert.equal(result.tasks[2].status, 'pending');
	assert.equal(result.tasks[2].items[0].text, 'Текст '.repeat(100));
	assert.equal(result.tasks[3].items[0].preview, false);
	assert.equal(JSON.stringify(result).includes('secret'), false);
	assert.equal(JSON.stringify(result).includes('chatId'), false);
	assert.equal((await call(`/scheduled/${albumId}/media/0/preview`, 'wrong')).status, 401);
	assert.equal((await call('/scheduled/bad/media/0/preview')).status, 400);
	assert.equal((await call(`/scheduled/${photoId}/media/0/preview`)).status, 200);
	assert.equal((await call(`/scheduled/${photoId}/media/0/preview?full=1`)).status, 200);
	const video = await call(`/scheduled/${albumId}/media/1/file`);
	assert.equal(video.status, 200);
	assert.equal(video.headers.get('content-type'), 'video/mp4');
	assert.deepEqual(files, ['photo-thumb', 'full-photo-secret', 'album-video-secret']);
	assert.equal((await call(`/scheduled/${albumId}/media/5/preview`)).status, 404);
	mongoose.connection.readyState = 0;
	assert.equal((await call('/scheduled')).status, 503);
});
