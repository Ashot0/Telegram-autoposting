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

	const job = schedule.scheduleJob(kievDate.toDate(), () =>
		sendScheduledMessage(scheduledMessage, bot));

	if (!job) {
		console.error('Не удалось создать задание планировщика');
		await ScheduledMessage.deleteOne({ _id: scheduledMessage._id });
		await sendReply(message, '❌ Не удалось создать задание отправки.');
		return;
	}

	scheduledMessage.jobId = job.name;
	await scheduledMessage.save();
	await sendReply(message, `⏳ Отправка запланирована на ${kievDate.format(
		'YYYY-MM-DD HH:mm (Europe/Kiev)'
	)}`);
}

// New and restored jobs share the same publication and cleanup behavior.
async function sendScheduledMessage(record, bot) {
	const data = record.messageData;
	try {
		if (record.mediaGroupId) {
			await sendMediaGroup(data.media);
		} else if (data.isText) {
			await sendTextMessage(data.content, data.entities);
		} else {
			await sendMessage(data.chatId, data.messageId, data.content,
				data.entities || data.captionEntities, data.showCaptionAboveMedia,
				data.hasMediaSpoiler, {
					type: data.type, media: data.fileId, caption: data.content,
					caption_entities: data.entities || data.captionEntities,
					show_caption_above_media: data.showCaptionAboveMedia, has_media_spoiler: data.hasMediaSpoiler,
				});
		}
	} catch (error) {
		console.error(`[SCHEDULE] Send failed: ${error.message}`);
		record.status = 'failed';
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
		const messageIds = record.mediaGroupId
			? data.media.map((item) => item.messageId) : [data.messageId];
		for (const messageId of messageIds) {
			try {
				await bot.telegram.deleteMessage(data.chatId, messageId);
			} catch (error) {
				console.error(`[SCHEDULE] Cleanup failed: ${error.message}`);
			}
		}
		await ScheduledMessage.deleteOne({ _id: record._id });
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
		const job = schedule.scheduleJob(msg.sendDate, () => sendScheduledMessage(msg, bot));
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
	scheduleMessage,
	restoreScheduledMessages,
	removeScheduleMarker,
};
