const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

function setup(t, { scheduled = false, duplicate = false, waitForAlbum = false } = {}) {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	t.mock.method(console, 'log', () => {});
	t.mock.method(console, 'error', () => {});
	const calls = [];
	let handler;
	const bot = { on: (event, callback) => { assert.equal(event, 'message'); handler = callback; } };
	const setupHandler = loadModule('src/handlers/messageHandler.js', {
		'../config': { ADMIN_ID: 7, SEND_COOLDOWN: 600000 },
		'./pauseHandlers': { handlePauseCommand: async () => { calls.push('pause'); } },
		'./scheduleHandler': { processScheduledMessage: async () => { calls.push('schedule'); return scheduled; } },
		'./mediaHandler': Object.fromEntries(['processMediaGroup', 'processMediaMessage', 'processTextMessage'].map((name) =>
			[name, async (...args) => {
				calls.push({ name, args });
				if (name === 'processMediaGroup' && waitForAlbum) await new Promise(() => {});
			}])),
		'../services/duplicateChecker': { checkMessageDuplicate: async () => { calls.push('duplicate'); return duplicate; } },
		'../services/Sends': { sendReply: async () => {} },
	});
	const manager = {};
	setupHandler(bot, manager);
	const receive = (message, chatId = 7) => handler({ chat: { id: chatId },
		message: { chat: { id: chatId }, message_id: 10, ...message }, deleteMessage: async () => { calls.push('delete'); } });
	return { calls, receive, bot, manager };
}

test('unauthorized messages are ignored before any scheduling or queue access', async (t) => {
	const s = setup(t);
	await s.receive({ text: 'Текст' }, 8);
	t.mock.timers.tick(600000);
	assert.deepEqual(s.calls, []);
});

test('standalone dated messages bypass cooldown and ordinary duplicate checks', async (t) => {
	const s = setup(t, { scheduled: true, duplicate: true });
	await s.receive({ text: '02-12-2099 15:00 Допис' });
	assert.deepEqual(s.calls, ['schedule']);
	t.mock.timers.tick(600000);
	assert.deepEqual(s.calls, ['schedule']);
});

test('album members go directly to collection before individual scheduling or duplicate checks', async (t) => {
	const s = setup(t, { scheduled: true, duplicate: true });
	await s.receive({ media_group_id: 'album', caption: '02-12-2099 15:00 Допис' });
	assert.equal(s.calls.length, 1);
	assert.equal(s.calls[0].name, 'processMediaGroup');
	assert.equal(s.calls[0].args[2], s.manager);
	assert.equal(s.calls[0].args[3], s.bot);
});

test('an album cooldown does not hold the incoming update open past the Telegram handler timeout', async (t) => {
	const s = setup(t, { waitForAlbum: true });
	await s.receive({ media_group_id: 'album' });
	assert.equal(s.calls[0].name, 'processMediaGroup');
});

test('pause text commands are accepted before queue or scheduling work', async (t) => {
	const s = setup(t);
	await s.receive({ text: '⏸️ Пауза' });
	assert.deepEqual(s.calls, ['pause']);
});

for (const kind of ['text', 'photo']) {
	test(`ordinary ${kind} waits for cooldown and passes duplicate checks`, async (t) => {
		const s = setup(t);
		await s.receive(kind === 'text' ? { text: 'Допис' } : { photo: [{ file_id: 'photo' }] });
		assert.deepEqual(s.calls, ['schedule']);
		t.mock.timers.tick(600000);
		await new Promise((resolve) => setImmediate(resolve));
		assert.equal(s.calls[1], 'duplicate');
		assert.equal(s.calls[2].name, kind === 'text' ? 'processTextMessage' : 'processMediaMessage');
	});
}

test('ordinary duplicates are deleted without being added to the queue', async (t) => {
	const s = setup(t, { duplicate: true });
	await s.receive({ text: 'Допис' });
	t.mock.timers.tick(600000);
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(s.calls, ['schedule', 'duplicate', 'delete']);
});
