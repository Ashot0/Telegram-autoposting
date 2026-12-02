const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

const remoteAdmin = 987654321;

for (const group of [false, true]) {
	for (const authorized of [false, true]) {
		test(`delete ${group ? 'album' : 'single message'} command ${authorized ? 'accepts the remote admin' : 'rejects another chat'}`, async () => {
			const handlers = [];
			const calls = [];
			const bot = { action: (pattern, handler) => { handlers.push({ pattern, handler }); },
				telegram: { deleteMessage: async (...args) => { calls.push(['delete', ...args]); } } };
			const manager = {
				removeFromQueue: async (id) => { calls.push(['single', id]); },
				removeMediaGroupFromQueue: async (id) => {
					calls.push(['group', id]);
					return { chatId: remoteAdmin, media: [{ messageId: 10 }, { messageId: 20 }] };
				},
			};
			loadModule('src/handlers/deleteHandlers.js', { '../config': { ADMIN_ID: remoteAdmin } })(bot, manager);
			const payload = group ? 'delete_from_queue_media_album' : 'delete_from_queue_10';
			const { handler, pattern } = handlers.find((entry) => entry.pattern.test(payload));
			await handler({ chat: { id: authorized ? remoteAdmin : 123 }, match: pattern.exec(payload),
				deleteMessage: async () => { calls.push(['deleteNotice']); },
				answerCbQuery: async (text) => { calls.push(['answer', text]); } });
			if (authorized) {
				assert.equal(calls[0][0], group ? 'group' : 'single');
				assert.deepEqual(calls.filter((call) => call[0] === 'delete').map((call) => call[2]), group ? [10, 20] : [10]);
			} else {
				assert.deepEqual(calls, [['answer', 'Недостаточно прав.']]);
			}
		});
	}
}

test('pause callback uses the configured remote administrator and can resume', async () => {
	let callback;
	const answers = [];
	const bot = { action: (_action, handler) => { callback = handler; }, telegram: {
		sendMessage: async () => ({ message_id: 10 }), editMessageText: async () => {},
	} };
	const manager = loadModule('src/managers/pauseManager.js', { '../config': { ADMIN_ID: remoteAdmin } });
	manager.registerPauseHandlers(bot);
	const press = (id) => callback({ chat: { id }, answerCbQuery: async (text) => { answers.push(text); } });
	await press(123);
	assert.equal(manager.getIsPaused(), false);
	await press(remoteAdmin);
	assert.equal(manager.getIsPaused(), true);
	await press(remoteAdmin);
	assert.equal(manager.getIsPaused(), false);
	assert.equal(answers.length, 3);
});
