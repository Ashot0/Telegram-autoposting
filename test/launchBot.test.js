const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

test('launch retries network failures with capped backoff, clears readiness and omits secret URLs', async (t) => {
	const logs = [];
	t.mock.method(console, 'warn', (...args) => logs.push(args.join(' ')));
	const waits = [];
	let ready = false;
	const launchBot = loadModule('src/utils/launchBot.js', {
		'node:timers/promises': { setTimeout: async (ms) => {
			assert.equal(ready, false, 'control API reports unavailable while reconnecting');
			waits.push(ms);
		} },
	});
	let attempts = 0;
	let unavailable = 0;
	await launchBot({ launch: async (onReady) => {
		onReady();
		if (++attempts <= 5) {
			throw Object.assign(new Error('https://api.telegram.org/botSECRET/deleteWebhook'), {
				name: 'FetchError', code: 'ETIMEDOUT',
			});
		}
	} }, () => { ready = true; }, () => {
		ready = false;
		unavailable++;
	});
	assert.deepEqual(waits, [5000, 10000, 20000, 30000, 30000]);
	assert.equal(unavailable, 5);
	assert.equal(attempts, 6);
	assert.equal(ready, true);
	assert.equal(logs.length, 5);
	assert.ok(logs.every((line) => line.includes('ETIMEDOUT') && !line.includes('SECRET')));
});

test('launch respects Telegram retry_after before reconnecting', async (t) => {
	t.mock.method(console, 'warn', () => {});
	const waits = [];
	const launchBot = loadModule('src/utils/launchBot.js', {
		'node:timers/promises': { setTimeout: async (ms) => { waits.push(ms); } },
	});
	let attempts = 0;
	await launchBot({ launch: async () => {
		if (++attempts === 1) throw { code: 429, parameters: { retry_after: 60 } };
	} }, () => {}, () => {});
	assert.deepEqual(waits, [60000]);
	assert.equal(attempts, 2);
});

test('launch propagates permanent errors without retrying and clears readiness', async () => {
	for (const code of [401, 409, undefined]) {
		const error = Object.assign(new Error('permanent failure'), { code });
		let unavailable = false;
		const launchBot = loadModule('src/utils/launchBot.js', {
			'node:timers/promises': { setTimeout: async () => assert.fail('unexpected retry') },
		});
		await assert.rejects(launchBot({ launch: async () => { throw error; } },
			() => {}, () => { unavailable = true; }), (actual) => actual === error);
		assert.equal(unavailable, true);
	}
});
