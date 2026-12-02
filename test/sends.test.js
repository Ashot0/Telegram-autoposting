const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

function setup() {
	const calls = [];
	const telegram = Object.fromEntries(['copyMessages', 'sendMediaGroup', 'copyMessage', 'sendMessage'].map((name) =>
		[name, async (...args) => { calls.push({ name, args }); }]));
	const services = loadModule('src/services/Sends.js', {
		telegraf: { Telegraf: class { constructor() { this.telegram = telegram; } } },
		'../config': { CHANNEL_ID: 'channel', ADMIN_ID: 7, BOT_TOKEN: 'test' },
		'./adminLogService': {},
	});
	return { services, telegram, calls };
}

test('ordinary albums copy source message IDs in ascending order without mutating the queue', async () => {
	const s = setup();
	const media = [{ messageId: 30 }, { messageId: 10 }, { messageId: 20 }];
	await s.services.sendMediaGroup(media, 7);
	assert.deepEqual(s.calls, [{ name: 'copyMessages', args: ['channel', 7, [10, 20, 30]] }]);
	assert.deepEqual(media.map((item) => item.messageId), [30, 10, 20]);
});

test('scheduled and restored albums send saved file IDs in source order with valid Telegram fields', async () => {
	const s = setup();
	const media = [
		{ type: 'video', media: 'video', messageId: 30, fileName: 'video.mp4' },
		{ type: 'photo', media: 'photo', messageId: 10, caption: 'Допис', has_media_spoiler: true,
			show_caption_above_media: true, caption_entities: [{ type: 'bold', offset: 0, length: 5 }] },
	];
	await s.services.sendMediaGroup(media);
	const call = s.calls[0];
	assert.equal(call.name, 'sendMediaGroup');
	assert.deepEqual(call.args[1].map((item) => item.media), ['photo', 'video']);
	assert.equal(call.args[1][0].has_spoiler, true);
	assert.equal(call.args[1][0].show_caption_above_media, true);
	assert.deepEqual(call.args[1][0].caption_entities, media[1].caption_entities);
	assert.equal(Object.hasOwn(call.args[1][0], 'messageId'), false);
	assert.equal(Object.hasOwn(call.args[1][1], 'fileName'), false);
	assert.equal(media[0].messageId, 30);
});

test('empty albums are rejected before contacting Telegram', async () => {
	const s = setup();
	await assert.rejects(s.services.sendMediaGroup([]));
	await assert.rejects(s.services.sendMediaGroup(null));
	assert.deepEqual(s.calls, []);
});

test('Telegram failures propagate so queue and scheduler can retain unsent posts', async () => {
	const s = setup();
	s.telegram.sendMediaGroup = async () => { throw new Error('429 Too Many Requests'); };
	await assert.rejects(s.services.sendMediaGroup([{ type: 'photo', media: 'file' }]), /429/);
});

test('single media keeps caption formatting and text uses entities', async () => {
	const s = setup();
	const entities = [{ type: 'bold', offset: 0, length: 5 }];
	await s.services.sendMessage(7, 10, 'Допис', entities, true, false);
	await s.services.sendTextMessage('Допис', entities);
	assert.deepEqual(s.calls[0], { name: 'copyMessage', args: ['channel', 7, 10, {
		caption: 'Допис', caption_entities: entities, show_caption_above_media: true, has_media_spoiler: false,
	}] });
	assert.deepEqual(s.calls[1], { name: 'sendMessage', args: ['channel', 'Допис', { entities }] });
});
