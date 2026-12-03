const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

function setup() {
	const calls = [];
	const telegram = Object.fromEntries(['copyMessages', 'sendMediaGroup', 'copyMessage', 'sendMessage', 'sendPhoto'].map((name) =>
		[name, async (...args) => { calls.push({ name, args }); }]));
	const services = loadModule('src/services/Sends.js', {
		telegraf: { Telegraf: class { constructor() { this.telegram = telegram; } } },
		'../config': { CHANNEL_ID: 'channel', ADMIN_ID: 7, BOT_TOKEN: 'test' },
		'./adminLogService': { addAdminLogMessage: async () => {} },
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

test('edited albums send saved captions in explicit order instead of copying original messages', async () => {
	const s = setup();
	await s.services.sendMediaGroup([
		{ type: 'photo', media: 'a', messageId: 30, position: 0, caption: 'changed', edited: true },
		{ type: 'photo', media: 'b', messageId: 10, position: 1, caption: '', edited: true },
	], 7);
	assert.equal(s.calls.some((call) => call.name === 'copyMessages'), false);
	assert.deepEqual(s.calls[0].args[1].map((item) => item.media), ['a', 'b']);
	assert.equal(s.calls[0].args[1][0].caption, 'changed');
});

test('a custom album order is sent directly when copyMessages cannot preserve that order', async () => {
	const s = setup();
	await s.services.sendMediaGroup([
		{ type: 'photo', media: 'first', messageId: 30, position: 0 },
		{ type: 'photo', media: 'second', messageId: 10, position: 1 },
	], 7);
	assert.equal(s.calls[0].name, 'sendMediaGroup');
	assert.deepEqual(s.calls[0].args[1].map((item) => item.media), ['first', 'second']);
});

test('edited single photos and text use saved content without copying the old source', async () => {
	const s = setup();
	const photos = [], texts = [];
	s.telegram.sendPhoto = async (...args) => { photos.push(args); };
	s.telegram.sendMessage = async (...args) => { texts.push(args); };
	await s.services.sendMessage(7, 10, undefined, undefined, undefined, undefined, { type: 'photo', media: 'new-file', caption: 'new caption', edited: true });
	await s.services.sendMessage(7, 10, undefined, undefined, undefined, undefined, { type: 'text', text: 'new text', edited: true });
	assert.equal(photos[0][1], 'new-file');
	assert.equal(photos[0][2].caption, 'new caption');
	assert.equal(texts[0][1], 'new text');
});

test('ordinary premium captions rebuild albums with explicit custom emoji entities', async () => {
	const s = setup();
	const entities = [{ type: 'custom_emoji', offset: 0, length: 2, custom_emoji_id: '1234567890123456789' }];
	let received;
	s.telegram.sendMediaGroup = async (_channel, media) => { received = media; return media.map((item) => ({ caption_entities: item.caption_entities })); };
	await s.services.sendMediaGroup([{ type: 'photo', media: 'photo', messageId: 1, caption: '😀', caption_entities: entities },
		{ type: 'photo', media: 'photo2', messageId: 2 }], 7);
	assert.deepEqual(received[0].caption_entities, entities);
	assert.deepEqual(s.calls, [], 'copyMessages cannot supply the saved entities explicitly');
});

test('premium text and single media pass their complete saved entities to Telegram', async () => {
	const s = setup();
	const entities = [{ type: 'custom_emoji', offset: 0, length: 2, custom_emoji_id: '1234567890123456789' }];
	const requests = [];
	s.telegram.sendMessage = async (_channel, text, options) => { requests.push({ text, options }); return { entities }; };
	s.telegram.sendPhoto = async (_channel, file, options) => { requests.push({ file, options }); return { caption_entities: entities }; };
	await s.services.sendMessage(7, 1, undefined, undefined, undefined, undefined, { type: 'text', text: '😀', entities });
	await s.services.sendMessage(7, 2, undefined, undefined, undefined, undefined, { type: 'photo', media: 'photo', caption: '😀', caption_entities: entities });
	assert.deepEqual(requests[0].options.entities, entities);
	assert.deepEqual(requests[1].options.caption_entities, entities);
});

test('Telegram silently dropping premium emoji produces a warning without retrying a published post', async (t) => {
	const s = setup();
	const warnings = [];
	t.mock.method(console, 'warn', (message) => warnings.push(message));
	s.telegram.sendMessage = async (chat, _text) => chat === 7 ? { message_id: 100 } : { text: '😀' };
	await assert.doesNotReject(s.services.sendTextMessage('😀', [
		{ type: 'custom_emoji', offset: 0, length: 2, custom_emoji_id: '123' },
	]));
	assert.equal(warnings.length, 1);
	assert.match(warnings[0], /Fragment/);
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
