const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');
const { processMediaGroup } = require('../src/handlers/mediaHandler');

const flush = () => new Promise((resolve) => setImmediate(resolve));
const photo = (id, caption) => ({ chat: { id: 7 }, message_id: id, media_group_id: 'album',
	photo: [{ file_id: `small-${id}`, width: 100 }, { file_id: `file-${id}`, width: 1000 }], caption });

function setup(t, { scheduled = false, cooldown = 0 } = {}) {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	t.mock.method(console, 'log', () => {});
	t.mock.method(console, 'error', () => {});
	const saved = [];
	const scheduledGroups = [];
	const deleted = [];
	const replies = [];
	let queueReads = 0;
	class QueueTask {
		constructor(data) { Object.assign(this, data); }
		async save() { saved.push(this); }
		static async findOne() { queueReads++; return null; }
		static async find() { queueReads++; return []; }
		static async countDocuments() { return saved.length + 4; }
	}
	const QueueManager = loadModule('src/managers/queueManager.js', {
		'../db': { connect: async () => {} },
		'../models/QueueTask': QueueTask,
		'../config': { SEND_COOLDOWN: cooldown },
		'../services/Sends': { sendReply: async (...args) => { replies.push(args); } },
		'../handlers/scheduleHandler': { processScheduledMessage: async (message, bot, media) => {
			if (scheduled) scheduledGroups.push({ message, bot, media: [...media] });
			return scheduled;
		} },
	});
	const manager = new QueueManager();
	const bot = { telegram: { deleteMessage: async (chat, id) => { deleted.push([chat, id]); } } };
	return { manager, bot, saved, scheduledGroups, deleted, replies, QueueTask, get queueReads() { return queueReads; } };
}

test('out-of-order album updates become one ordered ordinary queue entry', async (t) => {
	const s = setup(t);
	const first = processMediaGroup(photo(30), 'album', s.manager, s.bot);
	await processMediaGroup(photo(10, 'Початок'), 'album', s.manager, s.bot);
	await processMediaGroup(photo(20), 'album', s.manager, s.bot);
	t.mock.timers.tick(3000);
	await flush();
	assert.equal(s.saved.length, 0, 'wait for a quiet collection interval');
	t.mock.timers.tick(3000);
	await first;
	assert.equal(s.saved.length, 1);
	assert.deepEqual(s.saved[0].media.map((item) => item.messageId), [10, 20, 30]);
	assert.deepEqual(s.saved[0].media.map((item) => item.position), [0, 1, 2]);
	assert.equal(s.saved[0].media[0].thumbnail, 'small-10');
	assert.equal(s.replies[0][1], '✅ Медиафайлы добавлены в очередь. В очереди: 5.');
	assert.equal(s.manager.mediaGroups.size, 0);
	assert.equal(s.manager.processingGroups.size, 0);
});

test('dated albums bypass queue reads, duplicate suppression and the normal cooldown', async (t) => {
	const s = setup(t, { scheduled: true, cooldown: 600000 });
	const first = processMediaGroup(photo(20), 'album', s.manager, s.bot);
	await processMediaGroup(photo(10, '02-12-2099 15:00 Альбом'), 'album', s.manager, s.bot);
	t.mock.timers.tick(3000);
	await flush();
	t.mock.timers.tick(3000);
	await first;
	assert.equal(s.scheduledGroups.length, 1);
	assert.deepEqual(s.scheduledGroups[0].media.map((item) => item.messageId), [10, 20]);
	assert.equal(s.scheduledGroups[0].bot, s.bot);
	assert.equal(s.queueReads, 0);
	assert.equal(s.saved.length, 0);
	assert.deepEqual(s.deleted, []);
	assert.equal(s.manager.mediaGroups.size, 0);
});

test('ordinary albums retain the editing cooldown', async (t) => {
	const s = setup(t, { cooldown: 600000 });
	const pending = processMediaGroup(photo(10), 'album', s.manager, s.bot);
	t.mock.timers.tick(3000);
	await flush();
	assert.equal(s.saved.length, 0);
	t.mock.timers.tick(600000);
	await pending;
	assert.equal(s.saved.length, 1);
});

test('repeated delivery of the same update does not add an album item twice', async (t) => {
	const s = setup(t);
	const first = processMediaGroup(photo(10), 'album', s.manager, s.bot);
	await processMediaGroup(photo(10), 'album', s.manager, s.bot);
	t.mock.timers.tick(3000);
	await first;
	assert.equal(s.saved[0].media.length, 1);
});

test('duplicate albums are checked as a whole and their sources are cleaned up', async (t) => {
	const s = setup(t);
	s.QueueTask.findOne = async () => ({ mediaGroupId: 'album' });
	const pending = processMediaGroup(photo(10), 'album', s.manager, s.bot);
	t.mock.timers.tick(3000);
	await pending;
	assert.equal(s.saved.length, 0);
	assert.deepEqual(s.deleted, [[7, 10]]);
	assert.equal(s.manager.mediaGroups.size, 0);
});

test('album collection clears its processing state after storage failure', async (t) => {
	const s = setup(t);
	s.QueueTask.findOne = async () => { throw new Error('database offline'); };
	const pending = processMediaGroup(photo(10), 'album', s.manager, s.bot);
	t.mock.timers.tick(3000);
	await pending;
	assert.equal(s.manager.mediaGroups.size, 0);
	assert.equal(s.manager.processingGroups.size, 0);
});

test('schedule detection uses the dated caption even if that item did not arrive first', async () => {
	const calls = [];
	const { processScheduledMessage } = loadModule('src/handlers/scheduleHandler.js', {
		'../utils/scheduler': { scheduleMessage: async (...args) => { calls.push(args); } },
	});
	const media = [{ messageId: 10, caption: 'Без дати' }, { messageId: 20, caption: '02-12-2099 15:00 Альбом' }];
	const message = photo(10);
	assert.equal(await processScheduledMessage(message, {}, media), true);
	assert.equal(calls.length, 1);
	assert.equal(calls[0][0].message_id, 20);
	assert.equal(calls[0][0].media_group_id, 'album');
	assert.equal(calls[0][3], media);
	assert.equal(await processScheduledMessage(message, {}, [{ messageId: 10 }]), false);
});
