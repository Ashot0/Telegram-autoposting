const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

function setup(t, { paused = false, task = null } = {}) {
	t.mock.method(console, 'log', () => {});
	t.mock.method(console, 'error', () => {});
	const updates = [];
	const removed = [];
	const sent = [];
	const sources = [];
	const claims = [];
	const QueueTask = {
		findOneAndUpdate: async (...args) => { claims.push(args); return task; },
		updateOne: async (...args) => { updates.push(args); },
		deleteOne: async (filter) => { removed.push(filter); },
		countDocuments: async () => 0,
		find: async () => [],
	};
	const QueueManager = loadModule('src/managers/queueManager.js', {
		'../db': { connect: async () => {} },
		'../models/QueueTask': QueueTask,
		'./pauseManager': { getIsPaused: () => paused },
		'../services/Sends': { sendReply: async () => {} },
		'../handlers/scheduleHandler': {},
	});
	const manager = new QueueManager();
	const bot = { telegram: { deleteMessage: async (...args) => { sources.push(args); } } };
	const sendGroup = async (...args) => { sent.push({ type: 'group', args }); };
	const sendSingle = async (...args) => { sent.push({ type: 'single', args }); };
	return { manager, bot, QueueTask, claims, updates, removed, sent, sources,
		send: (group = sendGroup, single = sendSingle) => manager.sendMessageFromQueue(bot, 7, group, single) };
}

test('paused queue does not claim or send any record', async (t) => {
	const s = setup(t, { paused: true });
	assert.deepEqual(await s.send(), { status: 'paused' });
	assert.deepEqual(s.claims, []);
});

test('empty queue returns without attempting publication', async (t) => {
	const s = setup(t);
	assert.deepEqual(await s.send(), { status: 'empty' });
	assert.deepEqual(s.sent, []);
});

test('queue count includes unsent posts and excludes completed posts', async (t) => {
	const s = setup(t);
	s.QueueTask.countDocuments = async (filter) => {
		assert.deepEqual(filter, { status: { $ne: 'sent' } });
		return 5;
	};
	assert.equal(await s.manager.getQueueCount(), 5);
});

test('queue atomically claims the oldest task and permits recovery of stale processing records', async (t) => {
	const s = setup(t);
	await s.send();
	const [filter, update, options] = s.claims[0];
	assert.deepEqual(options, { sort: { createdAt: 1 }, new: true });
	assert.equal(update.$set.status, 'processing');
	assert.equal(filter.$or[2].status, 'processing');
	assert.ok(filter.$or[2].processingStartedAt.$lt instanceof Date);
});

test('ordinary albums are sorted, marked sent and removed after publication', async (t) => {
	const s = setup(t, { task: { _id: 'task', chatId: 7, media: [{ messageId: 20 }, { messageId: 10 }] } });
	assert.deepEqual(await s.send(), { status: 'sent' });
	assert.equal(s.sent[0].type, 'group');
	assert.deepEqual(s.sent[0].args[0].map((item) => item.messageId), [10, 20]);
	assert.equal(s.sent[0].args[1], 7);
	assert.equal(s.updates[0][1].$set.status, 'sent');
	assert.deepEqual(s.sources, [[7, 10], [7, 20]]);
	assert.deepEqual(s.removed, [{ _id: 'task', status: 'sent' }]);
});

test('single queue entries are copied by their original message ID', async (t) => {
	const s = setup(t, { task: { _id: 'task', chatId: 7, media: [{ messageId: 10 }] } });
	assert.deepEqual(await s.send(), { status: 'sent' });
	assert.deepEqual(s.sent, [{ type: 'single', args: [7, 10] }]);
});

test('ordinary premium posts pass saved entities to the sender', async (t) => {
	const item = { type: 'text', messageId: 10, text: '😀', entities: [
		{ type: 'custom_emoji', offset: 0, length: 2, custom_emoji_id: '123' },
	] };
	const s = setup(t, { task: { _id: 'task', chatId: 7, media: [item] } });
	assert.equal((await s.send()).status, 'sent');
	assert.equal(s.sent[0].args[6], item);
});

test('edited ordinary albums retain custom order and removed source messages are cleaned up', async (t) => {
	const s = setup(t, { task: { _id: 'task', chatId: 7, sourceMessageIds: [10, 20, 30], media: [
		{ type: 'photo', media: 'a', messageId: 20, position: 0, edited: true },
		{ type: 'photo', media: 'b', messageId: 10, position: 1, edited: true },
	] } });
	assert.equal((await s.send()).status, 'sent');
	assert.deepEqual(s.sent[0].args[0].map((item) => item.messageId), [20, 10]);
	assert.deepEqual(s.sources, [[7, 20], [7, 10], [7, 30]]);
});

test('edited single captions and text are passed to the sender even without custom emoji', async (t) => {
	for (const type of ['photo', 'text']) {
		const item = { type, media: 'file', caption: 'new', text: 'new', messageId: 10, edited: true };
		const s = setup(t, { task: { _id: 'task', chatId: 7, media: [item] } });
		assert.equal((await s.send()).status, 'sent');
		assert.equal(s.sent[0].args[6], item);
	}
});

test('failed publication returns the task to pending and keeps source messages', async (t) => {
	const s = setup(t, { task: { _id: 'task', chatId: 7, media: [{ messageId: 10 }] } });
	const result = await s.send(undefined, async () => { throw new Error('Telegram offline'); });
	assert.equal(result.status, 'error');
	assert.equal(s.updates[0][1].$set.status, 'pending');
	assert.deepEqual(s.sources, []);
	assert.deepEqual(s.removed, []);
});

test('source deletion failure does not cause a queued post to be resent', async (t) => {
	const s = setup(t, { task: { _id: 'task', chatId: 7, media: [{ messageId: 10 }] } });
	s.bot.telegram.deleteMessage = async () => { throw new Error('not found'); };
	assert.equal((await s.send()).status, 'sent');
	assert.equal(s.updates.length, 1);
	assert.deepEqual(s.removed, [{ _id: 'task', status: 'sent' }]);
});

test('whole-album duplicate comparison ignores arrival order and requires identical membership', async (t) => {
	const s = setup(t);
	s.QueueTask.find = async () => [{ media: [{ media: 'first' }, { media: 'last' }] }];
	assert.equal(await s.manager.isMediaGroupDuplicate([{ media: 'last' }, { media: 'first' }]), true);
	assert.equal(await s.manager.isMediaGroupDuplicate([{ media: 'first' }, { media: 'other' }]), false);
	assert.equal(await s.manager.isMediaGroupDuplicate([{ media: 'first' }]), false);
});
