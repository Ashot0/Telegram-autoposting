const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../test-support/loadModule.cjs');

const keys = ['BOT_TOKEN', 'CHANNEL_ID', 'ADMIN_ID', 'SEND_TIMER', 'SEND_COOLDOWN', 'PORT',
	'CONTROL_API_TOKEN', 'MONGODB_URI', 'MONGODB_COLLECTION', 'MONGODB_LOG_COLLECTION',
	'MONGODB_SCHEDULED_MESSAGE_COLLECTION', 'TIME_ZONE'];

function env(t, values) {
	const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
	for (const key of keys) {
		if (values[key] === undefined) delete process.env[key];
		else process.env[key] = values[key];
	}
	t.after(() => {
		for (const key of keys) {
			if (previous[key] === undefined) delete process.env[key];
			else process.env[key] = previous[key];
		}
	});
}

test('remote host configuration comes from its environment, including a different administrator and channel', (t) => {
	const values = {
		BOT_TOKEN: '999999:test-token', CHANNEL_ID: '-1009876543210', ADMIN_ID: '987654321',
		CONTROL_API_TOKEN: 'remote-control-secret', MONGODB_URI: 'mongodb://remote.invalid/bot',
		MONGODB_COLLECTION: 'remote_queue', MONGODB_LOG_COLLECTION: 'remote_logs',
		MONGODB_SCHEDULED_MESSAGE_COLLECTION: 'remote_scheduled', SEND_TIMER: '15 * * * *',
		SEND_COOLDOWN: '12000', PORT: '8765',
	};
	env(t, values);
	const config = loadModule('src/config.js', { dotenv: { config() {} } });
	for (const [key, value] of Object.entries(values)) {
		assert.equal(config[key], key === 'ADMIN_ID' ? Number(value) : value, key);
	}
	assert.equal(typeof config.ADMIN_ID, 'number', 'numeric Telegram IDs pass strict authorization checks');
});

test('dotenv preserves environment variables provided by the remote host', (t) => {
	env(t, { BOT_TOKEN: 'remote-token', ADMIN_ID: '987654321', CONTROL_API_TOKEN: 'remote-secret' });
	const dotenv = require('dotenv');
	loadModule('src/config.js', { dotenv: { config(options) {
		dotenv.populate(process.env, dotenv.parse('BOT_TOKEN=file-token\nADMIN_ID=123\nCONTROL_API_TOKEN=file-secret'), options);
	} } });
	assert.equal(process.env.BOT_TOKEN, 'remote-token');
	assert.equal(process.env.ADMIN_ID, '987654321');
	assert.equal(process.env.CONTROL_API_TOKEN, 'remote-secret');
});

test('optional queue settings keep the documented defaults on a clean host', (t) => {
	env(t, {});
	const config = loadModule('src/config.js', { dotenv: { config() {} } });
	assert.equal(config.SEND_TIMER, '0 * * * *');
	assert.equal(config.SEND_COOLDOWN, 600000);
	assert.equal(config.PORT, 10000);
});
