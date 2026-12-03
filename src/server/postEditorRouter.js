const express = require('express');
const crypto = require('node:crypto');
const path = require('node:path');
const mongoose = require('mongoose');
const QueueTask = require('../models/QueueTask');
const ScheduledMessage = require('../models/ScheduledMessage');
const { ADMIN_ID } = require('../config');
const { getFileId, getMediaDetails } = require('../utils/getFileId');
const { scheduledMedia, describeMedia, orderedMedia } = require('../utils/postMedia');
const editPost = require('../utils/editPost');
const { installScheduledJob, cancelScheduledJob } = require('../utils/scheduler');
const events = require('./controlEvents');

module.exports = function createPostEditorRouter(controls) {
	const router = express.Router();
	const uploads = new Map();
	const route = (handler) => (req, res, next) => Promise.resolve().then(() => handler(req, res)).catch(next);
	const editable = (scheduled) => scheduled ? { status: { $in: ['pending', 'failed'] } }
		: { $or: [{ status: 'pending' }, { status: { $exists: false } }] };
	const validate = (req, res, next) => {
		if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(400).json({ error: 'Некорректный ID поста.' });
		if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'MongoDB недоступна.' });
		next();
	};
	const expireUploads = () => {
		for (const [id, upload] of uploads) if (Date.now() - upload.at > 30 * 60 * 1000) {
			uploads.delete(id);
			controls.bot.telegram.deleteMessage(ADMIN_ID, upload.item.messageId).catch(() => {});
		}
	};
	router.post('/uploads', express.raw({ type: 'application/octet-stream', limit: '20mb' }), route(async (req, res) => {
		if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Выберите непустой файл до 20 МБ.' });
		if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'MongoDB недоступна.' });
		expireUploads();
		if (uploads.size >= 50) return res.status(429).json({ error: 'Слишком много несохранённых файлов. Завершите редактирование.' });
		const fileName = path.basename(String(req.query.name || 'file')).slice(0, 150);
		const extension = path.extname(fileName).toLowerCase();
		const type = ['.jpg', '.jpeg', '.png', '.webp'].includes(extension) ? 'photo'
			: ['.mp4', '.mov'].includes(extension) ? 'video' : extension === '.gif' ? 'animation'
				: ['.mp3', '.m4a'].includes(extension) ? 'audio' : 'document';
		const method = { photo: 'sendPhoto', video: 'sendVideo', animation: 'sendAnimation', audio: 'sendAudio', document: 'sendDocument' }[type];
		try {
			const message = await controls.bot.telegram[method](ADMIN_ID, { source: req.body, filename: fileName }, { disable_notification: true });
			const item = { type, media: getFileId(message), ...getMediaDetails(message), fileName,
				fileSize: req.body.length, messageId: message.message_id };
			if (!item.media) throw new Error('Missing uploaded file');
			const uploadId = crypto.randomUUID();
			uploads.set(uploadId, { item, at: Date.now() });
			res.json({ uploadId, ...describeMedia(item) });
		} catch (error) {
			console.error('[CONTROL] Upload failed:', error.code || 'UNKNOWN');
			res.status(502).json({ error: 'Не удалось загрузить файл в Telegram.' });
		}
	}));

	router.patch(['/:collection(queue|scheduled)/:id'], validate, route(async (req, res) => {
		const scheduled = req.params.collection === 'scheduled';
		const model = scheduled ? ScheduledMessage : QueueTask;
		const input = req.body;
		if (!input || !Number.isSafeInteger(input.editVersion) || input.editVersion < 0 ||
			Object.keys(input).some((key) => !['editVersion', 'items', 'sendDate'].includes(key)) ||
			(!Object.hasOwn(input, 'items') && !Object.hasOwn(input, 'sendDate'))) {
			return res.status(400).json({ error: 'Некорректные изменения поста.' });
		}
		const filter = { _id: req.params.id, ...editable(scheduled) };
		const record = await model.findOne(filter).lean();
		if (!record) return res.status(409).json({ error: 'Пост уже отправляется или удалён.' });
		const original = scheduled ? scheduledMedia(record) : orderedMedia(record.media);
		expireUploads();
		const media = Object.hasOwn(input, 'items') ? editPost(original, input.items, uploads) : original;
		let sendDate;
		if (Object.hasOwn(input, 'sendDate')) {
			if (!scheduled || typeof input.sendDate !== 'string' || !/(Z|[+-]\d{2}:\d{2})$/.test(input.sendDate)) {
				return res.status(400).json({ error: 'Укажите время с часовым поясом для отложенного поста.' });
			}
			sendDate = new Date(input.sendDate);
			if (!Number.isFinite(sendDate.getTime()) || sendDate <= new Date()) return res.status(400).json({ error: 'Время отправки должно быть в будущем.' });
		}
		const changes = {};
		if (Object.hasOwn(input, 'items')) {
			const sourceMessageIds = [...new Set([...(scheduled ? record.messageData?.sourceMessageIds || [] : record.sourceMessageIds || []),
				...original.map((item) => item.messageId), ...media.map((item) => item.messageId)].filter(Number.isSafeInteger))];
			if (scheduled) changes.messageData = { ...record.messageData, media, edited: true, sourceMessageIds };
			else Object.assign(changes, { media, sourceMessageIds });
		}
		if (sendDate) Object.assign(changes, { sendDate, status: 'pending' });
		const version = input.editVersion;
		filter.$and = [{ $or: [{ editVersion: version }, ...(version === 0 ? [{ editVersion: { $exists: false } }] : [])] }];
		const updated = await model.findOneAndUpdate(filter, { $set: changes, $inc: { editVersion: 1 } }, { new: true, runValidators: true });
		if (!updated) return res.status(409).json({ error: 'Пост изменился. Откройте редактор заново.' });
		if (scheduled && updated.status === 'pending') {
			if (!installScheduledJob(updated, controls.bot)) {
				const rollback = Object.fromEntries(Object.keys(changes).map((key) => [key, record[key]]));
				await model.updateOne({ _id: updated._id, editVersion: version + 1 }, { $set: rollback });
				return res.status(409).json({ error: 'Не удалось перенести задание. Выберите более позднее время.' });
			}
		}
		for (const item of input.items || []) if (item.uploadId) uploads.delete(item.uploadId);
		events.emit('changed');
		res.json({ updated: true, editVersion: version + 1 });
	}));

	router.delete('/scheduled/:id', validate, route(async (req, res) => {
		const record = await ScheduledMessage.findOneAndDelete({ _id: req.params.id, ...editable(true) });
		if (!record) return res.status(409).json({ error: 'Пост уже отправляется или удалён.' });
		cancelScheduledJob(record);
		events.emit('changed');
		res.json({ deleted: true });
	}));
	router.use((error, req, res, next) => {
		if (error.status === 400 || error.type === 'entity.too.large') return res.status(error.status || 413).json({ error: error.status === 400 ? error.message : 'Файл превышает 20 МБ.' });
		next(error);
	});
	return router;
};
