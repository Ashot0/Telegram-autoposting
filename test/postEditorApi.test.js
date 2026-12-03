const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const loadModule = require('../test-support/loadModule.cjs');
const request = require('../test-support/request.cjs');
require('../src/server/controlRouter');

function matches(record, filter) {
	return Object.entries(filter).every(([key, value]) => {
		if (key === '$or') return value.some((part) => matches(record, part));
		if (key === '$and') return value.every((part) => matches(record, part));
		if (value && typeof value === 'object' && !(value instanceof Date)) {
			if ('$in' in value) return value.$in.includes(record[key]);
			if ('$exists' in value) return (record[key] !== undefined) === value.$exists;
		}
		return record[key] === value;
	});
}
function model(records) {
	return {
		findOne: (filter) => ({ lean: async () => structuredClone(records.find((item) => matches(item, filter)) || null) }),
		findOneAndUpdate: async (filter, change) => {
			const record = records.find((item) => matches(item, filter)); if (!record) return null;
			Object.assign(record, change.$set);
			for (const [key, value] of Object.entries(change.$inc || {})) record[key] = (record[key] || 0) + value;
			return record;
		},
		findOneAndDelete: async (filter) => {
			const index = records.findIndex((item) => matches(item, filter)); return index < 0 ? null : records.splice(index, 1)[0];
		},
		updateOne: async (filter, change) => { const record = records.find((item) => matches(item, filter)); if (record) Object.assign(record, change.$set); },
	};
}
function setup(t) {
	const ready = mongoose.connection.readyState; mongoose.connection.readyState = 1;
	t.after(() => { mongoose.connection.readyState = ready; });
	const id = 'a'.repeat(24), scheduledId = 'b'.repeat(24);
	const queue = [{ _id: id, status: 'pending', chatId: 7, media: [
		{ type: 'photo', media: 'file-secret-a', messageId: 10, caption: 'first', caption_entities: [{ type: 'bold', offset: 0, length: 5 }] },
		{ type: 'video', media: 'file-secret-b', messageId: 20, caption: 'second' },
	] }];
	const scheduled = [{ _id: scheduledId, status: 'pending', sendDate: new Date('2099-01-01'), jobId: 'old-job',
		messageData: { chatId: 7, messageId: 10, type: 'photo', fileId: 'old-file', content: 'old' } }];
	const Queue = model(queue), Scheduled = model(scheduled);
	const jobs = [], canceled = [], uploads = [];
	let jobWorks = true;
	const createEditor = loadModule('src/server/postEditorRouter.js', {
		'../models/QueueTask': Queue, '../models/ScheduledMessage': Scheduled, '../config': { ADMIN_ID: 7 },
		'../utils/scheduler': { installScheduledJob: (record) => { jobs.push(record); return jobWorks ? {} : null; }, cancelScheduledJob: (record) => canceled.push(record) },
	});
	const createControl = loadModule('src/server/controlRouter.js', { './postEditorRouter': createEditor });
	const app = express(); app.use(express.json());
	app.use('/api/control', createControl('secret', { bot: { telegram: {
		sendPhoto: async (...args) => { uploads.push(args); return { message_id: 30, photo: [{ file_id: 'uploaded-secret', width: 640 }] }; },
		deleteMessage: async () => {},
	} } }));
	const call = (path, body, method = 'PATCH', token = 'secret') => request(app, `/api/control${path}`, {
		method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json' },
		body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body),
	});
	return { id, scheduledId, queue, scheduled, jobs, canceled, uploads, Queue, Scheduled, call, failJob: () => { jobWorks = false; } };
}

test('post editing requires authorization, validates IDs, versions, text and album constraints', async (t) => {
	const s = setup(t);
	assert.equal((await s.call(`/queue/${s.id}`, {}, 'PATCH', 'wrong')).status, 401);
	assert.equal((await s.call('/queue/bad', {})).status, 400);
	for (const body of [{}, { editVersion: 0 }, { editVersion: -1, items: [] }, { editVersion: 0, other: true },
		{ editVersion: 0, items: [] }, { editVersion: 0, items: [{ index: 99, text: '' }] },
		{ editVersion: 0, items: [{ index: 0, text: 123 }] }, { editVersion: 0, items: [{ index: 0, text: 'x'.repeat(1025) }] },
		{ editVersion: 0, items: [{ index: 0, text: '' }, { index: 0, text: '' }] },
		{ editVersion: 0, items: [{ type: 'text', text: 'x' }, { index: 0, text: '' }] }]) {
		assert.equal((await s.call(`/queue/${s.id}`, body)).status, 400, JSON.stringify(body));
	}
	assert.equal(s.queue[0].editVersion, undefined);
	assert.equal(s.queue[0].media[0].caption, 'first');
});

test('queue edits atomically change captions and order, preserve unchanged entities and reject stale versions', async (t) => {
	const s = setup(t);
	const changes = { editVersion: 0, items: [{ index: 1, text: 'new caption' }, { index: 0, text: 'first' }] };
	const result = await s.call(`/queue/${s.id}`, changes);
	assert.equal(result.status, 200);
	assert.deepEqual(s.queue[0].media.map((item) => item.media), ['file-secret-b', 'file-secret-a']);
	assert.equal(s.queue[0].media[0].caption, 'new caption');
	assert.deepEqual(s.queue[0].media[0].caption_entities, []);
	assert.equal(s.queue[0].media[1].caption_entities[0].type, 'bold');
	assert.deepEqual(s.queue[0].media.map((item) => item.position), [0, 1]);
	assert.ok(s.queue[0].media.every((item) => item.edited));
	assert.equal((await s.call(`/queue/${s.id}`, changes)).status, 409);
	const replaced = await s.call(`/queue/${s.id}`, { editVersion: 1, items: [{ type: 'text', text: 'text only' }] });
	assert.equal(replaced.status, 200);
	assert.equal(s.queue[0].media[0].type, 'text');
	assert.deepEqual(s.queue[0].sourceMessageIds.sort(), [10, 20]);
});

test('editor indices address the displayed Telegram order even when legacy storage is shuffled', async (t) => {
	const s = setup(t);
	s.queue[0].media.reverse();
	assert.equal((await s.call(`/queue/${s.id}`, { editVersion: 0, items: [{ index: 0, text: 'first visible photo' }] })).status, 200);
	assert.equal(s.queue[0].media[0].media, 'file-secret-a');
	assert.equal(s.queue[0].media[0].caption, 'first visible photo');
	assert.deepEqual(s.queue[0].sourceMessageIds.sort(), [10, 20]);
});

test('media uploads are authenticated and only opaque references can be added to a post', async (t) => {
	const s = setup(t);
	assert.equal((await s.call('/uploads?name=image.jpg', Buffer.from('image'), 'POST', 'wrong')).status, 401);
	assert.equal(s.uploads.length, 0);
	const upload = await (await s.call('/uploads?name=image.jpg', Buffer.from('image'), 'POST')).json();
	assert.ok(upload.uploadId);
	assert.equal(JSON.stringify(upload).includes('uploaded-secret'), false);
	const changed = await s.call(`/queue/${s.id}`, { editVersion: 0, items: [{ uploadId: upload.uploadId, text: 'uploaded' }] });
	assert.equal(changed.status, 200);
	assert.equal(s.queue[0].media[0].media, 'uploaded-secret');
	assert.equal(s.queue[0].media[0].caption, 'uploaded');
	assert.equal((await s.call(`/queue/${s.id}`, { editVersion: 1, items: [{ uploadId: upload.uploadId, text: '' }] })).status, 400);
	assert.equal((await s.call(`/queue/${s.id}`, { editVersion: 1, items: [{ uploadId: 'forged', media: 'injected', text: '' }] })).status, 400);
});

test('scheduled posts can be edited, moved and deleted, and processing posts are protected', async (t) => {
	const s = setup(t);
	const date = '2099-12-02T12:00:00+02:00';
	assert.equal((await s.call(`/scheduled/${s.scheduledId}`, { editVersion: 0, sendDate: date, items: [{ index: 0, text: 'changed' }] })).status, 200);
	assert.equal(s.scheduled[0].sendDate.toISOString(), '2099-12-02T10:00:00.000Z');
	assert.equal(s.scheduled[0].messageData.media[0].caption, 'changed');
	assert.equal(s.jobs.length, 1);
	s.scheduled[0].status = 'processing';
	assert.equal((await s.call(`/scheduled/${s.scheduledId}`, { editVersion: 1, sendDate: date })).status, 409);
	assert.equal((await s.call(`/scheduled/${s.scheduledId}`, undefined, 'DELETE')).status, 409);
	s.scheduled[0].status = 'pending';
	assert.equal((await s.call(`/scheduled/${s.scheduledId}`, undefined, 'DELETE')).status, 200);
	assert.equal(s.scheduled.length, 0);
	assert.equal(s.canceled.length, 1);
});

test('invalid and past dates are rejected and a failed reschedule restores the stored post', async (t) => {
	const s = setup(t);
	for (const date of ['yesterday', '2020-01-01T00:00:00Z', '2099-12-02T12:00:00']) {
		assert.equal((await s.call(`/scheduled/${s.scheduledId}`, { editVersion: 0, sendDate: date })).status, 400);
	}
	s.failJob();
	assert.equal((await s.call(`/scheduled/${s.scheduledId}`, { editVersion: 0, sendDate: '2099-12-02T12:00:00Z', items: [{ index: 0, text: 'changed' }] })).status, 409);
	assert.equal(s.scheduled[0].sendDate.toISOString(), '2099-01-01T00:00:00.000Z');
	assert.equal(s.scheduled[0].messageData.content, 'old');
	assert.equal(s.scheduled[0].editVersion, 1, 'rollback retains the incremented version to invalidate stale editors');
});
