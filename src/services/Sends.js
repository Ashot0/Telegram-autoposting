const { Telegraf } = require('telegraf');
const { Markup } = require('telegraf');
const { CHANNEL_ID, ADMIN_ID, BOT_TOKEN } = require('../config');
const {
	addAdminLogMessage,
	getAdminLogMessages,
	clearAdminLogMessages,
} = require('./adminLogService');

const bot = new Telegraf(BOT_TOKEN);
const { customEmojiEntities } = require('../utils/customEmoji');
const { orderedMedia } = require('../utils/postMedia');

async function verifyCustomEmoji(expected, received) {
	const key = (entity) => `${entity.offset}:${entity.length}:${entity.custom_emoji_id}`;
	const expectedIds = customEmojiEntities(expected).map(key).sort();
	if (!expectedIds.length) return;
	const receivedIds = customEmojiEntities(received).map(key).sort();
	if (expectedIds.length === receivedIds.length && expectedIds.every((id, index) => id === receivedIds[index])) return;
	const warning = 'Telegram не сохранил premium-эмодзи в опубликованном посте. Для custom emoji в канале боту нужен дополнительный username с Fragment; Premium владельца действует только в личных чатах и группах.';
	console.warn(`[EMOJI] ${warning}`);
	await sendReply(ADMIN_ID, `⚠️ ${warning}`);
}

// Функция для отправки обычного сообщения (копирование)
async function sendMessage(
	chatId,
	messageId,
	caption,
	caption_entities,
	show_caption_above_media,
	has_media_spoiler,
	source
) {
	try {
		if (source?.type === 'text' && (source.edited || customEmojiEntities(source.entities).length)) {
			await sendTextMessage(source.text, source.entities);
			return;
		}
		const options = {};
		if (caption !== undefined) {
			options.caption = caption;
			options.caption_entities = caption_entities;
			options.show_caption_above_media = show_caption_above_media;
			options.has_media_spoiler = has_media_spoiler;
		}
		const mediaMethods = { photo: 'sendPhoto', video: 'sendVideo', animation: 'sendAnimation',
			audio: 'sendAudio', document: 'sendDocument', voice: 'sendVoice', sticker: 'sendSticker', video_note: 'sendVideoNote' };
		if (source?.media && mediaMethods[source.type] && (source.edited || customEmojiEntities(source.caption_entities).length)) {
			const result = await bot.telegram[mediaMethods[source.type]](CHANNEL_ID, source.media, {
				caption: source.caption, caption_entities: source.caption_entities,
				show_caption_above_media: source.show_caption_above_media, has_spoiler: source.has_media_spoiler,
			});
			await verifyCustomEmoji(source.caption_entities, result?.caption_entities);
			return;
		}
		await bot.telegram.copyMessage(CHANNEL_ID, chatId, messageId, options);
	} catch (error) {
		throw new Error(`[ERROR] Ошибка при отправке сообщения: ${error.message}`);
	}
}

async function sendTextMessage(text, entities) {
	try {
		const result = await bot.telegram.sendMessage(CHANNEL_ID, text, { entities });
		await verifyCustomEmoji(entities, result?.entities);
	} catch (error) {
		throw new Error(`[ERROR] Ошибка при отправке текста: ${error.message}`);
	}
}

// Функция для отправки медиагруппы
async function sendMediaGroup(media, fromChatId) {
	if (!media || media.length === 0) {
		throw new Error('[ERROR] Медиагруппа пуста');
	}
	try {
		const sorted = orderedMedia(media);
		const messageIds = sorted.map((item) => item.messageId);
		const canCopyInOrder = messageIds.every((id, index) => Number.isSafeInteger(id) && id > 0 &&
			(index === 0 || id > messageIds[index - 1]));
		if (fromChatId && media.every((item) => item.messageId) &&
			canCopyInOrder && !media.some((item) => item.edited || customEmojiEntities(item.caption_entities).length)) {
			await bot.telegram.copyMessages(CHANNEL_ID, fromChatId, messageIds);
			return;
		}
		const result = await bot.telegram.sendMediaGroup(CHANNEL_ID, sorted.map((item) => ({
			type: item.type,
			media: item.media,
			caption: item.caption,
			caption_entities: item.caption_entities,
			show_caption_above_media: item.show_caption_above_media,
			has_spoiler: item.has_media_spoiler,
		})));
		for (let index = 0; index < sorted.length; index++) {
			await verifyCustomEmoji(sorted[index].caption_entities, result?.[index]?.caption_entities);
		}
	} catch (error) {
		throw new Error(
			`[ERROR] Ошибка при отправке медиагруппы: ${error.message}`
		);
	}
}

// Функция для отправки текстового ответа
async function sendReply(message, text, options = {}) {
	if (message && message.message_id) {
		options.reply_to_message_id = message.message_id;
	}
	try {
		const reply = await bot.telegram.sendMessage(
			message.chat?.id || message,
			text,
			options
		);

		if (message.chat?.id === ADMIN_ID || message === ADMIN_ID) {
			await addAdminLogMessage(reply.message_id); // Используем новую функцию
		}

		return reply;
	} catch (error) {
		console.error('[ERROR] Ошибка при отправке ответа:', error.message);
	}
}

async function sendReplyWithDeleteButton(message, text) {
	try {
		const inlineKeyboard = Markup.inlineKeyboard([
			Markup.button.callback(
				'Удалить из очереди',
				`delete_from_queue_${message.message_id}`
			),
		]);

		const options = { reply_markup: inlineKeyboard.reply_markup };
		if (message && message.message_id) {
			options.reply_to_message_id = message.message_id;
		}

		const reply = await bot.telegram.sendMessage(
			message.chat?.id || message,
			text,
			options
		);

		if (message.chat?.id === ADMIN_ID || message === ADMIN_ID) {
			await addAdminLogMessage(reply.message_id); // Используем новую функцию
		}
	} catch (error) {
		console.error(
			'[ERROR] Ошибка при отправке ответа с inline-кнопкой:',
			error.message
		);
	}
}

module.exports = {
	sendMessage,
	sendTextMessage,
	sendMediaGroup,
	sendReply,
	sendReplyWithDeleteButton,
	getAdminLogMessages, // Используем новую функцию
	clearAdminLogMessages, // Используем новую функцию
};
