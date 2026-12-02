const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('desktop controls refer to elements present in the layout', () => {
	const root = path.join(__dirname, '..', 'desktop');
	const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
	const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
	const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
	const references = new Set([...renderer.matchAll(/\$\('([^']+)'\)/g)].map((match) => match[1]));
	for (const id of references) assert.ok(ids.has(id), `Missing #${id}`);
	for (const page of ['overview', 'queue', 'scheduled', 'database', 'logs', 'performance', 'settings']) {
		assert.match(html, new RegExp(`data-view="${page}"`));
	}
});
