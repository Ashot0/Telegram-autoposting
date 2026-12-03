const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

test('dated album travels from incoming updates to one scheduled Telegram album, outside a paused queue', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	t.mock.method(console, 'log', () => {});
	const records = [];
	const jobs = [];
	const published = [];
	const deleted = [];
	const replies = { sendReply: async () => {}, sendReplyWithDeleteButton: async () => {} };
	const config = { ADMIN_ID: 987654321, CHANNEL_ID: '-1009876543210', BOT_TOKEN: 'remote-token', SEND_COOLDOWN: 600000 };
	const sends = loadModule('src/services/Sends.js', {
		'../config': config, './adminLogService': {},
		telegraf: { Telegraf: class { constructor() { this.telegram = {
			sendMediaGroup: async (...args) => { published.push(args); },
			copyMessages: async () => { throw new Error('a dated album must not copy the date marker'); },
		}; } } },
	});
	class ScheduledMessage {
		constructor(data) { Object.assign(this, { _id: 1, status: 'pending' }, data); }
		async save() { if (!records.includes(this)) records.push(this); }
		static async deleteOne() {}
		static async findOneAndUpdate(filter, update) {
			const record = records.find((item) => item._id === filter._id && item.status === 'pending');
			if (record) Object.assign(record, update.$set);
			return record;
		}
	}
	const scheduler = loadModule('src/utils/scheduler.js', {
		'node-schedule': { scheduleJob: (date, callback) => { jobs.push({ date, callback }); return { name: 'album-job' }; } },
		'../models/ScheduledMessage': ScheduledMessage,
		'../services/Sends': { ...sends, ...replies },
	});
	const scheduleHandler = loadModule('src/handlers/scheduleHandler.js', { '../utils/scheduler': scheduler });
	const QueueManager = loadModule('src/managers/queueManager.js', {
		'../config': config, '../db': { connect: async () => {} },
		'../models/QueueTask': new Proxy({}, { get() { throw new Error('dated messages must never access the ordinary queue'); } }),
		'../handlers/scheduleHandler': scheduleHandler, '../services/Sends': replies,
		'./pauseManager': { getIsPaused: () => true },
	});
	const mediaHandler = loadModule('src/handlers/mediaHandler.js', { '../services/Sends': replies });
	const setupHandler = loadModule('src/handlers/messageHandler.js', {
		'../config': config, './scheduleHandler': scheduleHandler, './mediaHandler': mediaHandler,
		'../services/Sends': replies,
	});
	let receive;
	const bot = { on: (_event, handler) => { receive = handler; }, telegram: {
		deleteMessage: async (...args) => { deleted.push(args); },
	} };
	const manager = new QueueManager();
	setupHandler(bot, manager);
	for (const id of [30, 10, 20]) {
		await receive({ chat: { id: config.ADMIN_ID }, message: {
			chat: { id: config.ADMIN_ID }, message_id: id, media_group_id: 'album',
			photo: [{ file_id: `file-${id}` }], caption: id === 10 ? '02-12-2099 15:00 Альбом' : undefined,
		} });
	}
	for (let i = 0; i < 2; i++) {
		t.mock.timers.tick(3000);
		await new Promise((resolve) => setImmediate(resolve));
	}
	assert.equal(records.length, 1);
	assert.deepEqual(records[0].messageData.media.map((item) => item.position), [0, 1, 2]);
	assert.equal(jobs.length, 1);
	assert.equal(manager.mediaGroups.size, 0);
	await jobs[0].callback();
	assert.equal(published.length, 1);
	assert.equal(published[0][0], config.CHANNEL_ID);
	assert.deepEqual(published[0][1].map((item) => item.media), ['file-10', 'file-20', 'file-30']);
	assert.equal(published[0][1][0].caption, 'Альбом');
	assert.deepEqual(deleted.map((item) => item[1]), [10, 20, 30]);
});
