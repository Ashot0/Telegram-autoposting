const crypto = require('node:crypto');
const inspector = require('node:inspector');
const express = require('express');
const mongoose = require('mongoose');
const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const QueueTask = require('../models/QueueTask');
const ScheduledMessage = require('../models/ScheduledMessage');
const { ADMIN_ID } = require('../config');
const { getIsPaused, setPaused, sendPauseKeyboard } = require('../managers/pauseManager');
const { getLogs } = require('./logBuffer');
const { scheduledMedia, describeMedia, orderedMedia } = require('../utils/postMedia');
const controlEvents = require('./controlEvents');
const createPostEditorRouter = require('./postEditorRouter');
const imageContentType = require('../utils/imageContentType');

function createControlRouter(token, controls) {
	const router = express.Router();
	const expected = crypto.createHash('sha256').update(token).digest();
	const eventLoop = monitorEventLoopDelay({ resolution: 20 });
	eventLoop.enable();
	let previousCpu = process.cpuUsage();
	let previousTime = performance.now();
	let profiling = false;

	router.use((req, res, next) => {
		const supplied = req.get('authorization');
		const match = /^Bearer (.+)$/.exec(supplied || '');
		const actual = crypto.createHash('sha256').update(match?.[1] || '').digest();
		if (!match || !crypto.timingSafeEqual(actual, expected)) {
			return res.status(401).json({ error: 'Неверный токен доступа' });
		}
		next();
	});

	const asyncRoute = (handler) => (req, res, next) =>
		Promise.resolve().then(() => handler(req, res)).catch(next);

	router.get('/status', asyncRoute(async (req, res) => {
		const databaseConnected = mongoose.connection.readyState === 1;
		res.json({
			botReady: controls.getBotReady(),
			paused: getIsPaused(),
			databaseConnected,
			queueCount: databaseConnected
				? await QueueTask.countDocuments({ status: { $ne: 'sent' } })
				: null,
			nextRun: controls.getNextRun(),
		});
	}));

	function readMetrics() {
		const now = performance.now();
		const cpu = process.cpuUsage(previousCpu);
		const elapsed = Math.max(now - previousTime, 1);
		previousCpu = process.cpuUsage();
		previousTime = now;
		const usage = process.memoryUsage();
		const metrics = {
			uptimeSeconds: Math.round(process.uptime()),
			cpuPercent: Math.round((cpu.user + cpu.system) / (elapsed * 10)) / 10,
			rssBytes: usage.rss,
			heapUsedBytes: usage.heapUsed,
			heapTotalBytes: usage.heapTotal,
			eventLoopP95Ms: Math.round(eventLoop.percentile(95) / 1e6 * 10) / 10,
		};
		eventLoop.reset();
		return metrics;
	}
	router.get('/metrics', (req, res) => res.json(readMetrics()));
	router.get('/events', (req, res) => {
		res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform',
			Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
		res.flushHeaders();
		const send = (event, data = {}) => {
			try { if (!res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
			catch { res.end(); }
		};
		const changed = () => send('refresh');
		controlEvents.on('changed', changed);
		send('refresh');
		const metrics = setInterval(() => send('metrics', readMetrics()), 5000);
		const reconcile = setInterval(changed, 30000);
		res.on('close', () => { clearInterval(metrics); clearInterval(reconcile); controlEvents.off('changed', changed); });
	});

	router.post('/profile', asyncRoute(async (req, res) => {
		if (profiling) return res.status(409).json({ error: 'Профилирование уже запущено' });
		profiling = true;
		const session = new inspector.Session();
		const post = (method) => new Promise((resolve, reject) => {
			session.post(method, (error, result) => error ? reject(error) : resolve(result));
		});
		try {
			session.connect();
			await post('Profiler.enable');
			await post('Profiler.start');
			await new Promise((resolve) => setTimeout(resolve, 10000));
			const { profile } = await post('Profiler.stop');
			res.json(profile);
		} finally {
			await post('Profiler.disable').catch(() => {});
			session.disconnect();
			profiling = false;
		}
	}));

	router.get('/logs', (req, res) => {
		const after = Number(req.query.after || 0);
		if (!Number.isSafeInteger(after) || after < 0) {
			return res.status(400).json({ error: 'Неверный номер записи' });
		}
		res.json({ entries: getLogs(after) });
	});

	router.get('/database', asyncRoute(async (req, res) => {
		if (mongoose.connection.readyState !== 1) {
			return res.status(503).json({ error: 'MongoDB недоступна' });
		}
		const [pending, processing, scheduled, failed, recentScheduled] = await Promise.all([
			QueueTask.countDocuments({ $or: [{ status: 'pending' }, { status: { $exists: false } }] }),
			QueueTask.countDocuments({ status: 'processing' }),
			ScheduledMessage.countDocuments({ status: 'pending' }),
			ScheduledMessage.countDocuments({ status: 'failed' }),
			ScheduledMessage.find({}, '_id sendDate status createdAt')
				.sort({ sendDate: 1 }).limit(100).lean(),
		]);
		res.json({ pending, processing, scheduled, failed, recentScheduled });
	}));

	router.get('/queue', asyncRoute(async (req, res) => {
		if (mongoose.connection.readyState !== 1) {
			return res.status(503).json({ error: 'MongoDB недоступна' });
		}
		const tasks = await QueueTask.find({ status: { $ne: 'sent' } })
			.sort({ createdAt: 1 }).limit(100).lean();
		res.json({ tasks: tasks.map((task) => ({
			id: String(task._id),
			createdAt: task.createdAt,
			status: task.status || 'pending',
			editVersion: task.editVersion || 0,
			items: orderedMedia(task.media).map((item) => ({
				type: item.type,
				text: (item.text || item.caption || '').slice(0, 300),
				fileName: item.fileName || null,
				fileSize: item.fileSize || null,
				duration: item.duration || null,
				preview: Boolean(item.thumbnail || ['photo', 'sticker'].includes(item.type) && item.media),
				previewVersion: item.thumbnail || ['photo', 'sticker'].includes(item.type) && item.media
					? crypto.createHash('sha256').update(item.thumbnail || item.media).digest('hex').slice(0, 12) : null,
			})),
		})) });
	}));

	router.get('/scheduled', asyncRoute(async (req, res) => {
		if (mongoose.connection.readyState !== 1) {
			return res.status(503).json({ error: 'MongoDB недоступна' });
		}
		const filter = { status: { $ne: 'sent' } };
		const [tasks, total] = await Promise.all([
			ScheduledMessage.find(filter).sort({ sendDate: 1, _id: 1 }).limit(100).lean(),
			ScheduledMessage.countDocuments(filter),
		]);
		res.json({ total, tasks: tasks.map((task) => ({
			id: String(task._id), createdAt: task.createdAt, sendDate: task.sendDate,
			status: task.status || 'pending', editVersion: task.editVersion || 0, items: scheduledMedia(task).map(describeMedia),
		})) });
	}));

	async function findMedia(req) {
		const isScheduled = req.path.startsWith('/scheduled/');
		const model = isScheduled ? ScheduledMessage : QueueTask;
		const task = await model.findOne({ _id: req.params.id, status: { $ne: 'sent' } },
			isScheduled ? 'messageData' : 'media').lean();
		return task ? (isScheduled ? scheduledMedia(task) : orderedMedia(task.media))?.[Number(req.params.index)] : null;
	}

	router.get(['/queue/:id/media/:index/preview', '/scheduled/:id/media/:index/preview'], asyncRoute(async (req, res) => {
		const index = Number(req.params.index);
		if (!/^[a-f\d]{24}$/i.test(req.params.id) || !Number.isSafeInteger(index) || index < 0 || index > 99) {
			return res.status(400).json({ error: 'Неверная запись' });
		}
		if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'MongoDB недоступна' });
		const item = await findMedia(req);
		const fullPhoto = req.query.full === '1' && item?.type === 'photo';
		const fileId = fullPhoto ? item.media : item?.thumbnail || (['photo', 'sticker'].includes(item?.type) ? item.media : null);
		if (!fileId) return res.status(404).json({ error: 'Превью недоступно' });
		try {
			const fileUrl = await controls.bot.telegram.getFileLink(fileId);
			const upstream = await fetch(fileUrl, { redirect: 'error', signal: AbortSignal.timeout(fullPhoto ? 30000 : 10000) });
			if (!upstream.ok || !upstream.body) return res.status(502).json({ error: 'Не удалось получить превью' });
			const extension = new URL(fileUrl).pathname.match(/\.(jpe?g|png|webp|gif)$/i)?.[1]?.toLowerCase();
			const types = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
			const type = upstream.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
			const declaredType = types[extension] || (Object.values(types).includes(type) ? type : null);
			const limit = (fullPhoto ? 20 : 3) * 1024 * 1024;
			if (Number(upstream.headers.get('content-length')) > limit) return res.status(413).json({ error: 'Превью слишком большое' });
			const chunks = [];
			let size = 0;
			for await (const chunk of upstream.body) {
				size += chunk.length;
				if (size > limit) return res.status(413).json({ error: 'Превью слишком большое' });
				chunks.push(chunk);
			}
			const data = Buffer.concat(chunks);
			const contentType = imageContentType(data) || declaredType;
			if (!contentType) return res.status(415).json({ error: 'Формат превью не поддерживается' });
			res.set({ 'Content-Type': contentType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
			res.send(data);
		} catch {
			res.status(502).json({ error: 'Не удалось получить превью' });
		}
	}));

	router.get(['/queue/:id/media/:index/file', '/scheduled/:id/media/:index/file'], asyncRoute(async (req, res) => {
		const index = Number(req.params.index);
		if (!/^[a-f\d]{24}$/i.test(req.params.id) || !Number.isSafeInteger(index) || index < 0 || index > 99) {
			return res.status(400).json({ error: 'Неверная запись' });
		}
		if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'MongoDB недоступна' });
		const item = await findMedia(req);
		if (!['video', 'video_note', 'animation'].includes(item?.type) || !item.media) {
			return res.status(404).json({ error: 'Видео недоступно' });
		}
		try {
			const fileUrl = await controls.bot.telegram.getFileLink(item.media);
			const upstream = await fetch(fileUrl, { redirect: 'error', signal: AbortSignal.timeout(30000) });
			if (!upstream.ok || !upstream.body) return res.status(502).json({ error: 'Не удалось получить видео' });
			const contentType = upstream.headers.get('content-type')?.split(';')[0].toLowerCase();
			if (!new URL(fileUrl).pathname.toLowerCase().endsWith('.mp4') && contentType !== 'video/mp4') {
				return res.status(415).json({ error: 'Формат видео не поддерживается' });
			}
			const limit = 20 * 1024 * 1024;
			if (Number(upstream.headers.get('content-length')) > limit) return res.status(413).json({ error: 'Видео превышает 20 МБ' });
			const chunks = [];
			let size = 0;
			for await (const chunk of upstream.body) {
				size += chunk.length;
				if (size > limit) return res.status(413).json({ error: 'Видео превышает 20 МБ' });
				chunks.push(chunk);
			}
			res.set({ 'Content-Type': 'video/mp4', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
			res.send(Buffer.concat(chunks));
		} catch {
			res.status(502).json({ error: 'Не удалось получить видео' });
		}
	}));

	router.post('/pause', asyncRoute(async (req, res) => {
		if (typeof req.body?.paused !== 'boolean') {
			return res.status(400).json({ error: 'Ожидается paused: true или false' });
		}
		setPaused(req.body.paused);
		controlEvents.emit('changed');
		if (controls.getBotReady()) {
			sendPauseKeyboard(controls.bot, ADMIN_ID)
				.catch((error) => console.error('[CONTROL] Pause keyboard:', error));
		}
		res.json({ paused: getIsPaused() });
	}));

	router.post('/send-next', asyncRoute(async (req, res) => {
		if (!controls.getBotReady()) {
			return res.status(503).json({ error: 'Бот ещё не запущен' });
		}
		if (mongoose.connection.readyState !== 1) {
			return res.status(503).json({ error: 'MongoDB недоступна' });
		}
		const result = await controls.sendNext();
		res.status(result.status === 'error' ? 502 : 200).json(result);
	}));

	router.delete('/queue/:id', asyncRoute(async (req, res) => {
		if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
			return res.status(400).json({ error: 'Неверный ID записи' });
		}
		if (mongoose.connection.readyState !== 1) {
			return res.status(503).json({ error: 'MongoDB недоступна' });
		}
		const task = await QueueTask.findOneAndDelete({
			_id: req.params.id,
			$or: [{ status: 'pending' }, { status: { $exists: false } }],
		});
		if (!task) return res.status(404).json({ error: 'Ожидающая запись не найдена' });
		controlEvents.emit('changed');
		res.json({ deleted: true });
	}));
	router.use(createPostEditorRouter(controls));

	router.use((error, req, res, next) => {
		console.error('[CONTROL] Request failed:', error);
		res.status(500).json({ error: 'Ошибка сервера' });
	});

	return router;
}

module.exports = createControlRouter;
