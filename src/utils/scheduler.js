const schedule = require('node-schedule');
const moment = require('moment-timezone');
const {
	sendMediaGroup,
	sendMessage,
	sendTextMessage,
	sendReply,
} = require('../services/Sends');
const ScheduledMessage = require('../models/ScheduledMessage');
const { getFileId, getMediaType, getMediaDetails } = require('./getFileId');
const { scheduledMedia, orderedMedia } = require('./postMedia');
const controlEvents = require('../server/controlEvents');

const activeJobs = new Map();

function cancelScheduledJob(record) {
	const key = String(record._id);
	const job = activeJobs.get(key);
	if (job) { job.cancel(); activeJobs.delete(key); }
	else if (record.jobId) schedule.cancelJob(record.jobId);
}

function installScheduledJob(record, bot) {
	const key = String(record._id);
	const expectedDate = record.sendDate;
	let job;
	const run = async () => {
		let claimed;
		try {
			claimed = await ScheduledMessage.findOneAndUpdate({
				_id: record._id, status: 'pending', sendDate: expectedDate,
			}, { $set: { status: 'processing' } }, { new: true });
		} catch (error) {
			console.error('[SCHEDULE] Не удалось прочитать задание:', error.code || 'UNKNOWN');
			if (activeJobs.get(key) === job) {
				job = schedule.scheduleJob(new Date(Date.now() + 5000), run);
				if (job) activeJobs.set(key, job);
			}
			return;
		}
		if (!claimed) return;
		controlEvents.emit('changed');
		await sendScheduledMessage(claimed, bot);
		if (activeJobs.get(key) === job) activeJobs.delete(key);
	};
	job = schedule.scheduleJob(expectedDate, run);
	if (!job) return null;
	const previous = activeJobs.get(key);
	if (previous) previous.cancel();
	else if (record.jobId) schedule.cancelJob(record.jobId);
	activeJobs.set(key, job);
	return job;
}

function removeScheduleMarker(content, entities, match) {
	const markerStart = match.index;
	const markerEnd = markerStart + match[0].length;
	const withoutMarker = content.slice(0, markerStart) + content.slice(markerEnd);
	const leadingWhitespace = withoutMarker.length - withoutMarker.trimStart().length;
	const trimmedEnd = withoutMarker.trimEnd().length;

	const adjustedEntities = (entities || [])
		.map((entity) => {
			const entityEnd = entity.offset + entity.length;
			if (entity.offset < markerEnd && entityEnd > markerStart) return null;

			const offset =
				entity.offset >= markerEnd
					? entity.offset - match[0].length
					: entity.offset;
			if (offset < leadingWhitespace || offset + entity.length > trimmedEnd) {
				return null;
			}
			return { ...entity, offset: offset - leadingWhitespace };
		})
		.filter(Boolean);

	return {
		content: withoutMarker.trim(),
		entities: adjustedEntities,
	};
}

async function scheduleMessage(message, match, bot, media) {
	const [_, day, month, year, hour, minute] = match;
	const isText = typeof message.text === 'string';
	const originalContent = message.caption || message.text || '';
	const originalEntities = message.caption_entities || message.entities || [];
	const processed = removeScheduleMarker(originalContent, originalEntities, match);

	// Создаем дату в Киевском часовом поясе
	const kievDate = moment.tz(
		`${year}-${month}-${day} ${hour}:${minute}`,
		'YYYY-MM-DD HH:mm',
		true,
		'Europe/Kiev'
	);

	// Проверяем, что дата в будущем (по Киеву)
	if (!kievDate.isValid()) {
		await sendReply(message, '❌ Некорректная дата или время. Формат: ДД-ММ-ГГГГ ЧЧ:ММ.');
		return;
	}
	if (!kievDate.isAfter(moment())) {
		await sendReply(message, '❌ Указанная дата уже прошла.');
		return;
	}

	// Сохраняем сообщение в базу данных (в UTC)
	const scheduledMessage = new ScheduledMessage({
		sendDate: kievDate.toDate(), // сохраняем как Date (UTC)
		mediaGroupId: media ? message.media_group_id : undefined,
		messageData: {
			type: isText ? 'text' : getMediaType(message),
			...getMediaDetails(message),
			fileId: getFileId(message),
			chatId: message.chat.id,
			messageId: message.message_id,
			content: processed.content,
			entities: processed.entities,
			isText,
			showCaptionAboveMedia: message.show_caption_above_media,
			hasMediaSpoiler: message.has_media_spoiler,
			media: media?.map((item) => item.messageId === message.message_id
				? { ...item, caption: processed.content, caption_entities: processed.entities }
				: { ...item }).sort((first, second) => first.messageId - second.messageId),
		},
	});

	await scheduledMessage.save();

	const job = installScheduledJob(scheduledMessage, bot);

	if (!job) {
		console.error('Не удалось создать задание планировщика');
		await ScheduledMessage.deleteOne({ _id: scheduledMessage._id });
		await sendReply(message, '❌ Не удалось создать задание отправки.');
		return;
	}

	scheduledMessage.jobId = job.name;
	await scheduledMessage.save();
	controlEvents.emit('changed');
	await sendReply(message, `⏳ Отправка запланирована на ${kievDate.format(
		'YYYY-MM-DD HH:mm (Europe/Kiev)'
	)}`);
}

// New and restored jobs share the same publication and cleanup behavior.
async function sendScheduledMessage(record, bot) {
	const data = record.messageData;
	const media = orderedMedia(scheduledMedia(record));
	try {
		if (media.length > 1) {
			await sendMediaGroup(media);
		} else if (media[0].type === 'text' || data.isText && !data.edited) {
			await sendTextMessage(media[0].text || data.content, media[0].entities || data.entities);
		} else {
			const item = media[0];
			await sendMessage(data.chatId, data.messageId, item.caption ?? data.content,
				item.caption_entities || data.entities || data.captionEntities, data.showCaptionAboveMedia,
				data.hasMediaSpoiler, {
					...item, caption: item.caption ?? data.content,
					caption_entities: item.caption_entities || data.entities || data.captionEntities,
					show_caption_above_media: item.show_caption_above_media ?? data.showCaptionAboveMedia,
					has_media_spoiler: item.has_media_spoiler ?? data.hasMediaSpoiler,
				});
		}
	} catch (error) {
		console.error(`[SCHEDULE] Send failed: ${error.message}`);
		record.status = 'failed';
		controlEvents.emit('changed');
		try {
			await record.save();
		} catch (storageError) {
			console.error(`[SCHEDULE] Could not save failure: ${storageError.message}`);
		}
		await sendReply(data.chatId, `❌ Ошибка отправки: ${error.message}`);
		return;
	}

	// Failure to delete a source message must not mark a published post as failed.
	try {
		record.status = 'sent';
		await record.save();
		const messageIds = [...new Set([...(data.sourceMessageIds || []),
			...media.map((item) => item.messageId), data.messageId].filter(Number.isSafeInteger))];
		for (const messageId of messageIds) {
			try {
				await bot.telegram.deleteMessage(data.chatId, messageId);
			} catch (error) {
				console.error(`[SCHEDULE] Cleanup failed: ${error.message}`);
			}
		}
		await ScheduledMessage.deleteOne({ _id: record._id });
		activeJobs.delete(String(record._id));
		controlEvents.emit('changed');
	} catch (error) {
		console.error(`[SCHEDULE] Could not finalize publication: ${error.message}`);
		await sendReply(data.chatId, '⚠️ Пост опубликован, но не удалось обновить запись в базе данных. Проверьте её перед повторной отправкой.');
	}
}

// Восстановление заданий при запуске
async function restoreScheduledMessages(bot) {
	const now = moment().tz('Europe/Kiev').toDate(); // Текущее время по Киеву

	const messages = await ScheduledMessage.find({
		status: 'pending',
		sendDate: { $gt: now },
	});

	if (messages.length) {
		console.log('Восстановление заданий при запуске');
	}

	for (const msg of messages) {
		const job = installScheduledJob(msg, bot);
		if (!job) {
			msg.status = 'failed';
			await msg.save();
			continue;
		}
		msg.jobId = job.name;
		await msg.save();
	}
}

module.exports = {
	installScheduledJob,
	cancelScheduledJob,
	scheduleMessage,
	restoreScheduledMessages,
	removeScheduleMarker,
};
