const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const createControlRouter = require('../src/server/controlRouter');
const events = require('../src/server/controlEvents');

test('authenticated live updates push changes and metrics and release timers and listeners on disconnect', (t) => {
	t.mock.timers.enable({ apis: ['setInterval'] });
	const router = createControlRouter('secret', {});
	const handler = router.stack.find((entry) => entry.route?.path === '/events').route.stack[0].handle;
	const res = new EventEmitter(); const frames = [];
	Object.assign(res, { set() {}, flushHeaders() {}, write: (frame) => frames.push(frame), destroyed: false });
	const before = events.listenerCount('changed');
	handler({}, res);
	assert.equal(events.listenerCount('changed'), before + 1);
	assert.match(frames[0], /event: refresh/);
	events.emit('changed'); assert.equal(frames.length, 2);
	t.mock.timers.tick(5000); assert.match(frames[2], /event: metrics/);
	res.emit('close');
	assert.equal(events.listenerCount('changed'), before);
	const count = frames.length; t.mock.timers.tick(30000); events.emit('changed');
	assert.equal(frames.length, count);
});
