const { getFileId } = require('../utils/getFileId');
const describeMessage = require('../utils/describeMessage');
const { handlePauseCommand } = require('./pauseHandlers');
const { processScheduledMessage } = require('./scheduleHandler');
const {
	processMediaGroup,
	processMediaMessage,
	processTextMessage,
} = require('./mediaHandler');
const duplicateChecker = require('../services/duplicateChecker');
const { sendReply } = require('../services/Sends');
const { ADMIN_ID, SEND_COOLDOWN } = require('../config');

module.exports = (bot, queueManager) => {
	bot.on('message', async (ctx) => {
		if (ctx.chat.id !== ADMIN_ID) return;

		console.log(describeMessage(ctx.message));

		const { message } = ctx;
		const text = message.text;

		// Обработка команд паузы
		if (text === '⏸️ Пауза' || text === '▶️ Возобновить') {
			await handlePauseCommand(bot, ctx);
			return;
		}

		// Dated messages bypass the ordinary queue and its editing cooldown.
		const handleError = async (error) => {
			console.error(`[ERROR] Processing message: ${error.message}`);
			await sendReply(message, `❌ Ошибка обработки: ${error.message}`);
		};
		if (message.media_group_id) {
			// Ordinary album collection may span the cooldown, beyond Telegraf's update timeout.
			processMediaGroup(message, message.media_group_id, queueManager, bot).catch(handleError);
			return;
		}
		try {
			if (await processScheduledMessage(message, bot)) return;
		} catch (error) {
			await handleError(error);
			return;
		}

		setTimeout(() => {
			(async () => {
				// Проверка дубликатов
				if (await duplicateChecker.checkMessageDuplicate(message, queueManager)) {
					await ctx.deleteMessage();
					return;
				}

				// Обработка одиночных медиа
				const fileId = getFileId(message);
				if (fileId) {
					await processMediaMessage(message, fileId, queueManager);
					return;
				}

				// Обработка текстовых сообщений
				if (text) {
					await processTextMessage(message, queueManager);
				}
			})().catch(handleError);
		}, SEND_COOLDOWN);
	});
};
