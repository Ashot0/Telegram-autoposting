const test = require('node:test');
const assert = require('node:assert/strict');
const { getFileId, getMediaType } = require('../src/utils/getFileId');
const QueueTask = require('../src/models/QueueTask');
const ScheduledMessage = require('../src/models/ScheduledMessage');
const loadModule = require('../test-support/loadModule.cjs');

for (const type of ['video', 'document', 'audio', 'animation', 'sticker', 'voice', 'video_note']) {
	test(`recognizes ${type} and extracts its file ID`, () => {
		const message = { [type]: { file_id: `${type}-file` } };
		assert.equal(getMediaType(message), type);
		assert.equal(getFileId(message), `${type}-file`);
	});
}

test('photos use the full size file while text has no file ID', () => {
	assert.equal(getFileId({ photo: [{ file_id: 'small' }, { file_id: 'large' }] }), 'large');
	assert.equal(getMediaType({ text: 'Допис' }), undefined);
	assert.equal(getFileId({ text: 'Допис' }), null);
});

test('ordinary media and text preserve queue fields and confirm after saving', async () => {
	const tasks = [];
	const replies = [];
	const handler = loadModule('src/handlers/mediaHandler.js', {
		'../services/Sends': { sendReplyWithDeleteButton: async (...args) => { replies.push(args); } },
	});
	const queue = {
		addToQueue: async (data) => { tasks.push(data); },
		getQueueCount: async () => tasks.length + 2,
	};
	await handler.processMediaMessage({ chat: { id: 7 }, message_id: 10, video: {
		file_id: 'video', thumbnail: { file_id: 'thumb' }, file_name: 'clip.mp4', file_size: 100, duration: 5,
	}, caption: 'Допис', caption_entities: [{ type: 'bold', offset: 0, length: 5 }] }, 'video', queue);
	await handler.processTextMessage({ chat: { id: 7 }, message_id: 20, text: 'Текст',
		entities: [{ type: 'italic', offset: 0, length: 5 }] }, queue);
	assert.equal(tasks[0].media[0].thumbnail, 'thumb');
	assert.equal(tasks[0].media[0].fileName, 'clip.mp4');
	assert.equal(tasks[0].media[0].duration, 5);
	assert.equal(tasks[1].media[0].text, 'Текст');
	assert.equal(tasks[1].media[0].entities[0].type, 'italic');
	assert.equal(replies.length, 2);
	assert.equal(replies[0][1], '✅ Медиафайл добавлен в очередь. В очереди: 3.');
});

function duplicateChecker() {
	return loadModule('src/services/duplicateChecker.js', {
		'../services/Sends': { sendReply: async () => {} },
	});
}

test('duplicate files are checked within the sender chat', async () => {
	const checked = [];
	assert.equal(await duplicateChecker().checkMessageDuplicate({ chat: { id: 7 }, message_id: 10,
		video: { file_id: 'file' } }, {
		isMediaDuplicate: async (...args) => { checked.push(args); return true; },
		getQueue: async () => { throw new Error('should short-circuit'); },
	}), true);
	assert.deepEqual(checked, [['file', 7]]);
});

test('identical ordinary text is suppressed but unrelated text is retained', async () => {
	const manager = { getQueue: async () => [{ media: [{ type: 'text', messageId: 1, text: 'Допис' }] }] };
	const checker = duplicateChecker();
	assert.equal(await checker.checkMessageDuplicate({ chat: { id: 7 }, message_id: 2, text: 'Допис' }, manager), true);
	assert.equal(await checker.checkMessageDuplicate({ chat: { id: 7 }, message_id: 3, text: 'Інше' }, manager), false);
});

test('queue schema validates media and allows text without a file ID', () => {
	assert.equal(new QueueTask({ chatId: 7, media: [{ type: 'text', messageId: 10, text: 'Допис' }] }).validateSync(), undefined);
	assert.ok(new QueueTask({ chatId: 7, media: [{ type: 'photo', messageId: 10 }] }).validateSync());
	assert.ok(new QueueTask({ chatId: 7, media: [{ type: 'unknown', media: 'file', messageId: 10 }] }).validateSync());
	const task = new QueueTask({ chatId: 7, media: [{ type: 'photo', media: 'file', messageId: 10 }] });
	assert.equal(task.status, 'pending');
	assert.equal(task.validateSync(), undefined);
});

test('scheduled schema retains complete album data and rejects missing dates', () => {
	const record = new ScheduledMessage({ sendDate: new Date('2099-12-02'), mediaGroupId: 'album',
		messageData: { chatId: 7, media: [{ type: 'photo', media: 'file', messageId: 10 }] } });
	assert.equal(record.validateSync(), undefined);
	assert.equal(record.status, 'pending');
	assert.equal(record.messageData.media[0].messageId, 10);
	assert.ok(new ScheduledMessage({ messageData: {} }).validateSync());
});
