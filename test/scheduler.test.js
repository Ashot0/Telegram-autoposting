const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

const marker = '02-12-2099 15:00';
const matchDate = (text) => text.match(/(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})/);

function setup(t) {
	t.mock.method(console, 'error', () => {});
	t.mock.method(console, 'log', () => {});
	const records = [];
	const jobs = [];
	const removed = [];
	const replies = [];
	const sends = [];
	const deletions = [];
	class ScheduledMessage {
		constructor(data) { Object.assign(this, { _id: records.length + 1, status: 'pending' }, data); }
		async save() { if (!records.includes(this)) records.push(this); }
		static async deleteOne(filter) { removed.push(filter); }
		static async find() { return records; }
		static async findOneAndUpdate(filter, update) {
			const record = records.find((entry) => entry._id === filter._id && entry.status === filter.status &&
				new Date(entry.sendDate).getTime() === new Date(filter.sendDate).getTime());
			if (record) Object.assign(record, update.$set);
			return record || null;
		}
	}
	const schedule = { scheduleJob: (date, callback) => {
		const job = { name: `job-${jobs.length}`, date, callback, canceled: false, cancel() { this.canceled = true; } };
		jobs.push(job);
		return job;
	}, cancelJob() {} };
	const services = Object.fromEntries(['sendMediaGroup', 'sendMessage', 'sendTextMessage'].map((name) =>
		[name, async (...args) => { sends.push({ name, args }); }]));
	services.sendReply = async (...args) => { replies.push(args); };
	const bot = { telegram: { deleteMessage: async (...args) => { deletions.push(args); } } };
	const scheduler = loadModule('src/utils/scheduler.js', {
		'node-schedule': schedule,
		'../services/Sends': services,
		'../models/ScheduledMessage': ScheduledMessage,
	});
	return { scheduler, records, jobs, removed, replies, sends, deletions, bot, services, schedule };
}

test('scheduled album is persisted as one ordered job, strips the date and preserves formatting', async (t) => {
	const s = setup(t);
	const caption = `${marker} Альбом`;
	const entities = [{ type: 'bold', offset: marker.length + 1, length: 6 }];
	const media = [
		{ type: 'video', media: 'last', messageId: 30, caption: 'Останній' },
		{ type: 'photo', media: 'first', messageId: 10, caption, caption_entities: entities },
		{ type: 'photo', media: 'middle', messageId: 20 },
	];
	await s.scheduler.scheduleMessage({ chat: { id: 7 }, message_id: 10,
		media_group_id: 'album', caption, caption_entities: entities }, matchDate(caption), s.bot, media);
	assert.equal(s.records.length, 1);
	assert.equal(s.jobs.length, 1);
	assert.equal(s.records[0].mediaGroupId, 'album');
	assert.equal(s.records[0].sendDate.toISOString(), '2099-12-02T13:00:00.000Z');
	assert.deepEqual(s.records[0].messageData.media.map((item) => item.messageId), [10, 20, 30]);
	assert.equal(s.records[0].messageData.media[0].caption, 'Альбом');
	assert.deepEqual(s.records[0].messageData.media[0].caption_entities, [{ type: 'bold', offset: 0, length: 6 }]);
	assert.equal(media[1].caption, caption, 'source data is unchanged');
	await s.jobs[0].callback();
	assert.equal(s.sends.length, 1);
	assert.equal(s.sends[0].name, 'sendMediaGroup');
	assert.equal(s.sends[0].args.length, 1, 'rebuild from file IDs so the date is not copied');
	assert.deepEqual(s.deletions, [[7, 10], [7, 20], [7, 30]]);
	assert.equal(s.records[0].status, 'sent');
	assert.deepEqual(s.removed, [{ _id: 1 }]);
});

for (const kind of ['text', 'photo']) {
	test(`scheduled ${kind} retains its standalone sending behavior`, async (t) => {
		const s = setup(t);
		const message = { chat: { id: 7 }, message_id: 10, [kind === 'text' ? 'text' : 'caption']: `${marker} Допис` };
		await s.scheduler.scheduleMessage(message, matchDate(`${marker} Допис`), s.bot);
		await s.jobs[0].callback();
		assert.equal(s.sends[0].name, kind === 'text' ? 'sendTextMessage' : 'sendMessage');
		assert.equal(kind === 'text' ? s.sends[0].args[0] : s.sends[0].args[2], 'Допис');
		assert.deepEqual(s.deletions, [[7, 10]]);
	});
}

for (const invalid of ['31-02-2099 15:00', '02-12-2099 25:00', '02-13-2099 15:00', '01-01-2000 00:00']) {
	test(`rejects invalid or past schedule ${invalid} without saving or sending`, async (t) => {
		const s = setup(t);
		await s.scheduler.scheduleMessage({ chat: { id: 7 }, message_id: 10, text: invalid }, matchDate(invalid), s.bot);
		assert.equal(s.records.length, 0);
		assert.equal(s.jobs.length, 0);
		assert.equal(s.replies.length, 1);
	});
}

test('failure to create a job removes the saved schedule and reports an error', async (t) => {
	const s = setup(t);
	s.schedule.scheduleJob = () => null;
	await s.scheduler.scheduleMessage({ chat: { id: 7 }, message_id: 10, text: marker }, matchDate(marker), s.bot);
	assert.deepEqual(s.removed, [{ _id: 1 }]);
	assert.match(s.replies[0][1], /Не удалось/);
});

test('restored albums use the same sender and delete every source message', async (t) => {
	const s = setup(t);
	s.records.push({ _id: 5, status: 'pending', sendDate: new Date('2099-12-02'), mediaGroupId: 'album',
		messageData: { chatId: 7, media: [{ messageId: 10 }, { messageId: 20 }] }, async save() {} });
	await s.scheduler.restoreScheduledMessages(s.bot);
	assert.equal(s.records[0].jobId, 'job-0');
	await s.jobs[0].callback();
	assert.equal(s.sends[0].name, 'sendMediaGroup');
	assert.deepEqual(s.deletions, [[7, 10], [7, 20]]);
	assert.equal(s.records[0].status, 'sent');
});

test('a rejected Telegram send leaves a failed record and does not delete sources', async (t) => {
	const s = setup(t);
	// Reload to replace the destructured service dependency.
	const scheduler = loadModule('src/utils/scheduler.js', {
		'node-schedule': s.schedule,
		'../models/ScheduledMessage': class {
			constructor(data) { Object.assign(this, { _id: 1, status: 'pending' }, data); s.records.push(this); }
			async save() {}
			static async findOneAndUpdate() { const record = s.records[0]; record.status = 'processing'; return record; }
		},
		'../services/Sends': { ...s.services, sendTextMessage: async () => { throw new Error('429'); } },
	});
	await scheduler.scheduleMessage({ chat: { id: 7 }, message_id: 10, text: marker }, matchDate(marker), s.bot);
	await s.jobs[0].callback();
	assert.equal(s.records[0].status, 'failed');
	assert.deepEqual(s.deletions, []);
	assert.deepEqual(s.removed, []);
});

test('source deletion failures do not turn a published schedule into a failed record', async (t) => {
	const s = setup(t);
	s.bot.telegram.deleteMessage = async () => { throw new Error('message too old'); };
	await s.scheduler.scheduleMessage({ chat: { id: 7 }, message_id: 10, text: marker }, matchDate(marker), s.bot);
	await s.jobs[0].callback();
	assert.equal(s.records[0].status, 'sent');
	assert.deepEqual(s.removed, [{ _id: 1 }]);
});

test('restoration handles a job that can no longer be registered', async (t) => {
	const s = setup(t);
	s.schedule.scheduleJob = () => null;
	s.records.push({ sendDate: new Date(), async save() {} });
	await s.scheduler.restoreScheduledMessages(s.bot);
	assert.equal(s.records[0].status, 'failed');
});

test('a database failure after publication reports the uncertain state without crashing the job', async (t) => {
	const s = setup(t);
	await s.scheduler.scheduleMessage({ chat: { id: 7 }, message_id: 10, text: marker }, matchDate(marker), s.bot);
	s.records[0].save = async () => { throw new Error('database disconnected'); };
	await assert.doesNotReject(s.jobs[0].callback());
	assert.equal(s.sends.length, 1);
	assert.deepEqual(s.deletions, []);
	assert.match(s.replies.at(-1)[1], /Пост опубликован/);
});

test('date removal adjusts UTF-16 entity offsets and drops entities overlapping the date', (t) => {
	const { scheduler } = setup(t);
	const text = `  😀 ${marker} Текст  `;
	const result = scheduler.removeScheduleMarker(text, [
		{ type: 'bold', offset: text.indexOf('Текст'), length: 5 },
		{ type: 'italic', offset: text.indexOf(marker), length: marker.length },
	], matchDate(text));
	assert.equal(result.content, '😀  Текст');
	assert.deepEqual(result.entities, [{ type: 'bold', offset: 4, length: 5 }]);
});

test('rescheduling cancels the old job and a raced callback cannot publish the old date', async (t) => {
	const s = setup(t);
	await s.scheduler.scheduleMessage({ chat: { id: 7 }, message_id: 10, text: marker }, matchDate(marker), s.bot);
	const old = s.jobs[0];
	s.records[0].sendDate = new Date('2099-12-03T12:00:00Z');
	s.records[0].messageData.media = [{ type: 'text', text: 'changed', edited: true }];
	s.records[0].messageData.edited = true;
	s.scheduler.installScheduledJob(s.records[0], s.bot);
	assert.equal(old.canceled, true);
	await old.callback();
	assert.equal(s.sends.length, 0);
	await Promise.all([s.jobs[1].callback(), s.jobs[1].callback()]);
	assert.equal(s.sends.length, 1);
	assert.equal(s.sends[0].args[0], 'changed');
});

test('deleted schedules cannot be published by an already queued callback', async (t) => {
	const s = setup(t);
	await s.scheduler.scheduleMessage({ chat: { id: 7 }, message_id: 10, text: marker }, matchDate(marker), s.bot);
	s.scheduler.cancelScheduledJob(s.records[0]);
	s.records.length = 0;
	await s.jobs[0].callback();
	assert.equal(s.jobs[0].canceled, true);
	assert.equal(s.sends.length, 0);
});

test('a scheduled job reads the latest edited captions and media order from storage', async (t) => {
	const s = setup(t);
	await s.scheduler.scheduleMessage({ chat: { id: 7 }, message_id: 10, text: marker }, matchDate(marker), s.bot);
	s.records[0].messageData = { chatId: 7, edited: true, media: [
		{ type: 'photo', media: 'first', messageId: 20, position: 0, caption: 'new', edited: true },
		{ type: 'video', media: 'second', messageId: 10, position: 1, edited: true },
	] };
	await s.jobs[0].callback();
	assert.deepEqual(s.sends[0].args[0].map((item) => item.media), ['first', 'second']);
	assert.equal(s.sends[0].args[0][0].caption, 'new');
});

test('scheduled premium emoji keep their IDs and UTF-16 ranges after removing the date', async (t) => {
	const s = setup(t);
	const caption = `${marker} 😀 Текст`;
	const entities = [{ type: 'custom_emoji', offset: marker.length + 1, length: 2, custom_emoji_id: '1234567890123456789' }];
	const message = { chat: { id: 7 }, message_id: 10, photo: [{ file_id: 'photo', width: 640 }], caption, caption_entities: entities };
	await s.scheduler.scheduleMessage(message, matchDate(caption), s.bot);
	assert.equal(s.records[0].messageData.fileId, 'photo');
	assert.equal(s.records[0].messageData.type, 'photo');
	assert.equal(s.records[0].messageData.thumbnail, 'photo');
	await s.jobs[0].callback();
	assert.deepEqual(s.sends[0].args[3], [{ ...entities[0], offset: 0 }]);
	assert.equal(s.sends[0].args[6].media, 'photo');
	assert.deepEqual(s.sends[0].args[6].caption_entities, [{ ...entities[0], offset: 0 }]);
});
