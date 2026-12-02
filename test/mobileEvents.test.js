const test = require('node:test');
const assert = require('node:assert/strict');
const loadMobile = require('../test-support/loadMobile.cjs');

test('mobile SSE reads split frames, authenticates, ignores unknown events and releases its stream', async () => {
	const controller = new AbortController();
	const events = [], calls = [];
	const parts = ['event: ref', 'resh\ndata: {}\n', '\nevent: metrics\ndata: {"cpuPercent":5}\n\nevent: unknown\ndata: {}\n\n'];
	const response = new Response(new ReadableStream({ start(stream) { for (const part of parts) stream.enqueue(new TextEncoder().encode(part)); stream.close(); } }));
	const { streamControl } = loadMobile('mobile/src/events.ts', { 'expo/fetch': { fetch: async (...args) => { calls.push(args); return response; } } });
	await assert.rejects(streamControl({ baseUrl: 'https://control.invalid', token: 'secret' }, (event, data) => events.push({ event, data }), controller.signal));
	assert.equal(calls[0][0], 'https://control.invalid/api/control/events');
	assert.equal(calls[0][1].headers.Authorization, 'Bearer secret');
	assert.deepEqual(events, [{ event: 'refresh', data: {} }, { event: 'metrics', data: { cpuPercent: 5 } }]);
	assert.equal(response.body.locked, false);
});

test('mobile SSE rejects unauthorized responses and invalid payloads', async () => {
	for (const response of [new Response('', { status: 401 }), new Response('event: metrics\ndata: bad\n\n')]) {
		const { streamControl } = loadMobile('mobile/src/events.ts', { 'expo/fetch': { fetch: async () => response } });
		await assert.rejects(streamControl({ baseUrl: 'https://control.invalid', token: 'secret' }, () => assert.fail('unexpected event'), new AbortController().signal));
	}
});
