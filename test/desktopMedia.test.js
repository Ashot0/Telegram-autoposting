const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise renderer behavior without launching the app or contacting a server.
function panel() {
	let document;
	class Element {
		constructor(tag = 'div') {
			this.tagName = tag; this.children = []; this.dataset = {}; this.events = {};
			this.hidden = false; this.value = ''; this.className = '';
			this.classList = { add() {}, toggle() {} };
		}
		set textContent(value) { this.text = String(value); this.children = []; }
		get textContent() { return (this.text || '') + this.children.map((child) => child.textContent).join(''); }
		append(...nodes) { this.children.push(...nodes); }
		replaceChildren(...nodes) { this.text = ''; this.children = nodes; }
		setAttribute(name, value) { this[name] = value; }
		removeAttribute(name) { delete this[name]; }
		addEventListener(name, handler) { (this.events[name] ||= []).push(handler); }
		removeEventListener() {}
		focus() { document.activeElement = this; }
		pause() {} load() {}
		querySelector(selector) {
			return descendants(this.children).find((node) => selector === '.item-body' ? node.className === 'item-body'
				: node.tagName === 'img' && (selector === 'img' || !node.src));
		}
	}
	const descendants = (nodes) => nodes.flatMap((node) => [node, ...descendants(node.children)]);
	const html = fs.readFileSync(path.join(__dirname, '../desktop/index.html'), 'utf8');
	const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => [match[1], new Element()]));
	for (const id of ['queue-filter', 'scheduled-filter', 'log-filter']) nodes.get(id).value = 'all';
	const views = [...html.matchAll(/data-view="([^"]+)"/g)].map((match) => {
		const node = new Element(); node.dataset.view = match[1]; return node;
	});
	document = {
		getElementById: (id) => nodes.get(id),
		createElement: (tag) => new Element(tag),
		createTextNode: (text) => { const node = new Element(); node.textContent = text; return node; },
		addEventListener() {}, removeEventListener() {},
		querySelectorAll: (selector) => selector === '[data-view]' ? views : selector === '[data-page]' ? []
			: descendants([...nodes.values()]).filter((node) => node.className === 'queue-media-tile'),
	};
	const calls = [];
	const items = [{ type: 'photo', text: 'Полный текст поста', preview: true }, { type: 'video', text: '', preview: false }];
	const data = {
		status: { botReady: true, paused: false, databaseConnected: true, queueCount: 0 },
		metrics: { cpuPercent: 1, rssBytes: 1, heapUsedBytes: 1, heapTotalBytes: 2, eventLoopP95Ms: 1, uptimeSeconds: 1 },
		database: { pending: 0, processing: 0, scheduled: 1, failed: 0, recentScheduled: [] },
		queue: { tasks: [] }, logs: { entries: [] },
		scheduled: { total: 1, tasks: [{ id: 'scheduled-id', sendDate: '2099-12-02T13:00:00Z', status: 'pending', items }] },
	};
	const context = vm.createContext({ document, URL, console, IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
		setInterval() {}, setTimeout() {}, clearTimeout() {},
		window: { botControl: {
			deletePost: async (...args) => { calls.push(['delete', ...args]); },
			restore: async () => null, call: async (action) => data[action],
			image: async (...args) => { calls.push(['image', ...args]); return 'data:image/jpeg;base64,photo'; },
			video: async (...args) => { calls.push(['video', ...args]); return 'data:video/mp4;base64,video'; },
		} },
	});
	context.window.postEditor = { open: (...args) => calls.push(['edit', ...args]) };
	vm.runInContext(fs.readFileSync(path.join(__dirname, '../desktop/renderer.js'), 'utf8'), context);
	return { nodes, views, calls, run: (code) => vm.runInContext(code, context),
		tiles: () => nodes.get('scheduled-queue-list').querySelector('.item-body').children.find((node) => node.className === 'queue-media-strip').children };
}

test('scheduled panel renders dates, complete post text and separate media links', async () => {
	const p = panel();
	await p.run('state.connected = true; refresh()');
	p.run('showPage("scheduled")');
	assert.equal(p.views.find((view) => view.dataset.view === 'scheduled').hidden, false);
	assert.equal(p.nodes.get('scheduled-total').textContent, '1 из 1');
	assert.match(p.nodes.get('scheduled-queue-list').textContent, /Полный текст поста/);
	assert.match(p.nodes.get('scheduled-queue-list').textContent, /Киев/);
	await p.tiles()[0].events.click[0]();
	assert.deepEqual(p.calls[0], ['image', 'scheduled-id', 0, 'scheduled']);
	assert.equal(p.nodes.get('image-viewer').hidden, false);
	assert.equal(p.nodes.get('video-player').hidden, true);
	await p.tiles()[1].events.click[0]();
	assert.deepEqual(p.calls[1], ['video', 'scheduled-id', 1, 'scheduled']);
	assert.equal(p.nodes.get('video-player').hidden, false);
	assert.equal(p.nodes.get('image-viewer').hidden, true);
	p.nodes.get('video-close').events.click[0]();
	assert.equal(p.nodes.get('video-dialog').hidden, true);
	assert.equal(p.nodes.get('video-player').src, undefined);
	p.nodes.get('scheduled-search').value = 'Несуществующий текст';
	p.nodes.get('scheduled-search').events.input[0]();
	assert.match(p.nodes.get('scheduled-queue-list').textContent, /Нет отложенных постов/);
});

test('scheduled desktop actions edit and delete the scheduled collection', async () => {
	const p = panel(); await p.run('state.connected = true; refresh()');
	const body = p.nodes.get('scheduled-queue-list').querySelector('.item-body');
	const actions = body.children.find((node) => node.className === 'post-actions');
	actions.children[0].events.click[0]();
	assert.equal(p.calls[0][0], 'edit'); assert.equal(p.calls[0][2], 'scheduled');
	const pending = actions.children[1].events.click[0]();
	p.nodes.get('dialog-confirm').events.click[0]();
	await pending;
	assert.deepEqual(p.calls[1], ['delete', 'scheduled', 'scheduled-id']);
});
