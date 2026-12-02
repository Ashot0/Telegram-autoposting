const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

test('remote control becomes ready when polling launches, while launch() is still pending', async () => {
	let controls;
	let onLaunch;
	let instance;
	const calls = [];
	const config = { BOT_TOKEN: 'remote-token', ADMIN_ID: 987654321, SEND_TIMER: '15 * * * *' };
	class Telegraf {
		constructor(token) {
			assert.equal(token, config.BOT_TOKEN);
			instance = this;
			this.telegram = { sendMessage: async (...args) => { calls.push(['notice', ...args]); } };
		}
		launch(callback) { onLaunch = callback; return new Promise(() => {}); }
	}
	loadModule('src/bot.js', {
		telegraf: { Telegraf },
		'node-schedule': { scheduleJob: (cron) => {
			assert.equal(cron, config.SEND_TIMER);
			return { nextInvocation: () => new Date('2099-01-01') };
		} },
		'./config': config,
		'./server/server': { startServer: (value) => { controls = value; } },
		'./server/logBuffer': { captureConsole() {} },
		'./utils/scheduler': { restoreScheduledMessages: async () => { calls.push(['restore']); } },
		'./utils/cleanup': { setupCleanup() {} },
		'./handlers/messageHandler': () => { calls.push(['messages']); },
		'./handlers/deleteHandlers': () => { calls.push(['deletion']); },
		'./handlers/editedMessageHandler': () => { calls.push(['edits']); },
		'./managers/queueManager': class {
			async sendMessageFromQueue(...args) { calls.push(['sendNext', ...args]); return { status: 'sent' }; }
		},
		'./managers/pauseManager': {
			registerPauseHandlers: () => { calls.push(['pauseHandlers']); },
			sendPauseKeyboard: async (bot, admin) => { calls.push(['keyboard', bot, admin]); },
		},
		'./services/Sends': {},
	});
	assert.equal(controls.getBotReady(), false);
	assert.equal(typeof onLaunch, 'function');
	onLaunch();
	assert.equal(controls.getBotReady(), true);
	assert.equal(calls.find((call) => call[0] === 'keyboard')[2], config.ADMIN_ID);
	assert.equal(controls.bot, instance);
	assert.deepEqual(await controls.sendNext(), { status: 'sent' });
	assert.equal(calls.find((call) => call[0] === 'sendNext')[2], config.ADMIN_ID);
	for (const handler of ['messages', 'deletion', 'edits', 'pauseHandlers']) {
		assert.ok(calls.some((call) => call[0] === handler));
	}
});
