const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function setup() {
	class Element {
		constructor(tag = 'div') { this.tag = tag; this.children = []; this.events = {}; this.value = ''; this.hidden = false; }
		append(...items) { this.children.push(...items); }
		replaceChildren(...items) { this.children = items; }
		setAttribute(name, value) { this[name] = value; }
		addEventListener(name, callback) { this.events[name] = callback; }
		focus() {}
		querySelectorAll() { return flatten([...nodes.values()]).filter((item) => ['button', 'input', 'textarea'].includes(item.tag)); }
	}
	const flatten = (items) => items.flatMap((item) => [item, ...flatten(item.children)]);
	const html = fs.readFileSync(path.join(__dirname, '../desktop/index.html'), 'utf8');
	const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => [match[1], new Element()]));
	const calls = [], files = [{ uploadId: 'new-file', type: 'photo', fileName: 'new.jpg' }];
	let reject = false, refreshes = 0;
	const window = { botControl: { uploadFiles: async () => files, updatePost: async (...args) => {
		calls.push(args); if (reject) throw new Error('Version conflict');
	} } };
	vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../desktop/postEditor.js'), 'utf8'), {
		window, document: { getElementById: (id) => nodes.get(id), createElement: (tag) => new Element(tag), addEventListener() {} }, Date,
	});
	const task = { id: 'a'.repeat(24), editVersion: 3, sendDate: '2099-12-02T10:00:00Z', items: [
		{ type: 'photo', text: 'first', fileName: 'first.jpg' }, { type: 'video', text: 'second', fileName: 'second.mp4' },
	] };
	window.postEditor.open(task, 'scheduled', async () => { refreshes++; });
	return { nodes, task, calls, window, rows: () => nodes.get('post-editor-items').children,
		submit: () => nodes.get('post-editor-form').events.submit({ preventDefault() {} }),
		fail: () => { reject = true; }, refreshed: () => refreshes };
}

test('desktop editor submits changed captions and explicit media order without modifying the displayed post', async () => {
	const s = setup();
	const caption = s.rows()[1].children[1]; caption.value = 'changed'; caption.events.input();
	s.rows()[1].children[2].children[0].events.click();
	await s.submit();
	assert.equal(s.calls[0][0], 'scheduled');
	assert.equal(s.calls[0][1], s.task.id);
	assert.equal(s.calls[0][2].editVersion, 3);
	assert.deepEqual(Array.from(s.calls[0][2].items, (item) => item.index), [1, 0]);
	assert.equal(s.calls[0][2].items[0].text, 'changed');
	assert.equal(s.task.items[1].text, 'second');
	assert.equal(s.nodes.get('post-editor').hidden, true);
	assert.equal(s.refreshed(), 1);
});

test('desktop editor supports removing and adding media and preserves drafts after server failures', async () => {
	const s = setup();
	s.rows()[0].children[2].children[2].events.click();
	await s.nodes.get('post-editor-add').events.click();
	s.fail(); await s.submit();
	assert.equal(s.calls[0][2].items.length, 2);
	assert.equal(s.calls[0][2].items[1].uploadId, 'new-file');
	assert.equal(s.nodes.get('post-editor').hidden, false);
	assert.equal(s.nodes.get('post-editor-error').textContent, 'Version conflict');
	assert.equal(s.nodes.get('post-editor-save').disabled, false);
});

test('desktop editor converts a selected future local time to an unambiguous ISO date', async () => {
	const s = setup();
	s.nodes.get('post-editor-date').value = '2099-12-03T15:30';
	await s.submit();
	assert.equal(s.calls[0][2].sendDate, new Date('2099-12-03T15:30').toISOString());
});

test('desktop editor rejects past dates and allows a media post to become a text post', async () => {
	const s = setup();
	s.nodes.get('post-editor-date').value = '2000-01-01T00:00';
	await s.submit(); assert.equal(s.calls.length, 0);
	s.window.postEditor.open(s.task, 'queue', async () => {});
	while (s.rows().length) s.rows()[0].children[2].children[2].events.click();
	s.nodes.get('post-editor-text').events.click();
	const text = s.rows()[0].children[1]; text.value = 'text only'; text.events.input();
	await s.submit();
	assert.equal(s.calls[0][2].items[0].type, 'text');
	assert.equal(s.calls[0][2].items[0].text, 'text only');
});
