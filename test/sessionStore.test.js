const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const createSessionStore = require('../desktop/sessionStore');

test('desktop connection is encrypted, restored, replaced and removed', async (t) => {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'autopost-session-test-'));
	t.after(async () => {
		assert.ok(path.resolve(directory).startsWith(`${path.resolve(os.tmpdir())}${path.sep}`));
		await fs.rm(directory, { recursive: true, force: true });
	});
	const encryption = {
		isEncryptionAvailable: () => true,
		encryptString: (value) => Buffer.from(value).reverse(),
		decryptString: (value) => Buffer.from(value).reverse().toString(),
	};
	const store = createSessionStore(directory, encryption);
	assert.equal(await store.load(), null);
	await store.save({ baseUrl: 'https://example.com', token: 'first-secret' });
	assert.equal((await fs.readFile(path.join(directory, 'connection.bin'), 'utf8')).includes('first-secret'), false);
	assert.deepEqual(await store.load(), { baseUrl: 'https://example.com', token: 'first-secret' });
	await store.save({ baseUrl: 'https://example.com', token: 'second-secret' });
	assert.equal((await store.load()).token, 'second-secret');
	await store.clear();
	assert.equal(await store.load(), null);
	await assert.rejects(createSessionStore(directory, { isEncryptionAvailable: () => false }).save({ token: 'secret' }), /недоступно/);
});
