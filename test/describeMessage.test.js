const test = require('node:test');
const assert = require('node:assert/strict');
const describeMessage = require('../src/utils/describeMessage');

test('incoming events explain media and album without dumping Telegram user data', () => {
	const text = describeMessage({ message_id: 12, media_group_id: 'album', photo: [{ file_id: 'SECRET' }],
		caption: 'Пример\nподписи', from: { username: 'private-user', first_name: 'Private' } });
	assert.equal(text, 'Получено: фото · сообщение №12 · альбом album · Пример подписи');
	assert.equal(text.includes('SECRET'), false);
	assert.equal(text.includes('private-user'), false);
});

test('incoming document events include the file name and bound long text', () => {
	const text = describeMessage({ message_id: 1, document: { file_id: 'file', file_name: 'report.pdf' }, caption: 'x'.repeat(2000) });
	assert.match(text, /документ.*report.pdf/);
	assert.ok(text.length < 200);
	assert.equal(describeMessage({ message_id: 2, text: 'Тест' }), 'Получено: текстовое сообщение · сообщение №2 · Тест');
});
