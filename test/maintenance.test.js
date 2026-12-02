const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

test('admin logs use one upserted document and deduplicate cleanup IDs', async () => {
	const updates = [];
	const service = loadModule('src/services/adminLogService.js', {
		'../models/AdminLogMessage': {
			updateOne: async (...args) => { updates.push(args); },
			find: async () => [{ messages: [1, 2] }, { messages: [2, 3] }],
			updateMany: async (...args) => { updates.push(args); },
		},
	});
	await service.addAdminLogMessage(10);
	assert.equal(updates[0][1].$push.messages, 10);
	assert.equal(updates[0][2].upsert, true);
	assert.deepEqual(await service.getAdminLogMessages(), [1, 2, 3]);
	await service.clearAdminLogMessages();
	assert.deepEqual(updates[1][1].$set.messages, []);
});

test('daily cleanup continues when an individual notification cannot be deleted', async (t) => {
	t.mock.method(console, 'log', () => {});
	t.mock.method(console, 'error', () => {});
	let run;
	let cleared = false;
	const deleted = [];
	const { setupCleanup } = loadModule('src/utils/cleanup.js', {
		'../services/adminLogService': {
			getAdminLogMessages: async () => [1, 2, 3],
			clearAdminLogMessages: async () => { cleared = true; },
		},
	});
	setupCleanup({ scheduleJob: (_cron, callback) => { run = callback; } }, { telegram: {
		deleteMessage: async (chat, id) => { deleted.push([chat, id]); if (id === 2) throw new Error('too old'); },
	} }, 987654321);
	await run();
	assert.deepEqual(deleted, [[987654321, 1], [987654321, 2], [987654321, 3]]);
	assert.equal(cleared, true);
});

test('process log buffer caps memory, supports cursors and limits response size', (t) => {
	const originals = Object.fromEntries(['log', 'info', 'warn', 'error'].map((level) => [level, console[level]]));
	t.after(() => Object.assign(console, originals));
	for (const level of Object.keys(originals)) console[level] = () => {};
	const { captureConsole, getLogs } = loadModule('src/server/logBuffer.js');
	captureConsole();
	for (let i = 0; i < 510; i++) console.log('entry %d', i);
	const logs = getLogs();
	assert.equal(logs.length, 100);
	assert.equal(logs[99].message, 'entry 509');
	assert.deepEqual(getLogs(logs[99].id), []);
	console.error('x'.repeat(2500));
	assert.equal(getLogs().at(-1).message.length, 2000);
	assert.equal(getLogs().at(-1).level, 'error');
});
