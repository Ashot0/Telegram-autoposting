const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const QueueTask = require('../src/models/QueueTask');
const ScheduledMessage = require('../src/models/ScheduledMessage');
const createControlRouter = require('../src/server/controlRouter');
const { orderedMedia } = require('../src/utils/postMedia');
const loadModule = require('../test-support/loadModule.cjs');
const request = require('../test-support/request.cjs');

test('partial, duplicated and invalid positions never override the original Telegram album order', () => {
	for (const positions of [[0, undefined, undefined], [0, 0, 1], [NaN, 1, 2], ['0', '1', '2']]) {
		const album = [30, 10, 20].map((messageId, index) => ({ messageId, position: positions[index] }));
		assert.deepEqual(orderedMedia(album).map((item) => item.messageId), [10, 20, 30]);
		assert.deepEqual(album.map((item) => item.messageId), [30, 10, 20], 'sorting does not mutate stored input');
	}
});

test('complete manual order wins, and unknown source IDs do not invent an order', () => {
	assert.deepEqual(orderedMedia([{ messageId: 10, position: 2 }, { messageId: 30, position: 0 }, { messageId: 20, position: 1 }]).map((item) => item.messageId), [30, 20, 10]);
	const unknown = [{ media: 'a' }, { messageId: 10, media: 'b' }, { media: 'c' }];
	assert.deepEqual(orderedMedia(unknown), unknown);
});

for (const manual of [false, true]) {
	test(`queue and scheduled previews, full images and publication use one ${manual ? 'manual' : 'Telegram'} album order`, async (t) => {
		const previous = mongoose.connection.readyState; mongoose.connection.readyState = 1;
		t.after(() => { mongoose.connection.readyState = previous; });
		const id = 'a'.repeat(24);
		const media = [30, 10, 20].map((messageId, index) => ({ type: 'photo', media: `file-${messageId}`, thumbnail: `thumb-${messageId}`,
			messageId, caption: `caption-${messageId}`, ...(manual ? { position: [0, 2, 1][index] } : index === 0 ? { position: 0 } : {}) }));
		const queued = { _id: id, status: 'pending', media };
		const scheduled = { _id: id, status: 'pending', messageData: { media } };
		const query = (values) => ({ sort: () => ({ limit: () => ({ lean: async () => values }) }) });
		t.mock.method(QueueTask, 'find', () => query([queued]));
		t.mock.method(QueueTask, 'findOne', () => ({ lean: async () => queued }));
		t.mock.method(ScheduledMessage, 'find', () => query([scheduled]));
		t.mock.method(ScheduledMessage, 'findOne', () => ({ lean: async () => scheduled }));
		t.mock.method(ScheduledMessage, 'countDocuments', async () => 1);
		const files = [];
		t.mock.method(global, 'fetch', async () => new Response('image', { headers: { 'content-type': 'image/jpeg' } }));
		const app = express();
		app.use('/api/control', createControlRouter('secret', { bot: { telegram: { getFileLink: async (file) => {
			files.push(file); return new URL(`https://api.telegram.org/file/botSECRET/${file}.jpg`);
		} } } }));
		const expected = manual ? [30, 20, 10] : [10, 20, 30];
		const call = (path) => request(app, `/api/control${path}`, { headers: { Authorization: 'Bearer secret' } });
		for (const collection of ['queue', 'scheduled']) {
			const list = await (await call(`/${collection}`)).json();
			assert.deepEqual(list.tasks[0].items.map((item) => item.text), expected.map((value) => `caption-${value}`));
			for (let index = 0; index < expected.length; index++) {
				assert.equal((await call(`/${collection}/${id}/media/${index}/preview`)).status, 200);
				assert.equal(files.at(-1), `thumb-${expected[index]}`);
				assert.equal((await call(`/${collection}/${id}/media/${index}/preview?full=1`)).status, 200);
				assert.equal(files.at(-1), `file-${expected[index]}`);
			}
		}
		const sent = [];
		const sends = loadModule('src/services/Sends.js', {
			telegraf: { Telegraf: class { constructor() { this.telegram = { sendMediaGroup: async (_channel, album) => { sent.push(album); } }; } } },
			'../config': { CHANNEL_ID: 'channel', ADMIN_ID: 7, BOT_TOKEN: 'test' }, './adminLogService': {},
		});
		await sends.sendMediaGroup(media);
		assert.deepEqual(sent[0].map((item) => item.media), expected.map((value) => `file-${value}`));
		assert.deepEqual(media.map((item) => item.messageId), [30, 10, 20]);
	});
}
