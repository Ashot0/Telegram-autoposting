const { Markup } = require('telegraf');
const { sendReply } = require('../services/Sends');
const { getIsPaused } = require('./pauseManager');
const QueueTask = require('../models/QueueTask');
const { connect } = require('../db');
const { SEND_COOLDOWN } = require('../config');
const { processScheduledMessage } = require('../handlers/scheduleHandler');
const { customEmojiEntities } = require('../utils/customEmoji');
const { orderedMedia } = require('../utils/postMedia');
const controlEvents = require('../server/controlEvents');

class QueueManager {
	constructor() {
		this.mediaGroups = new Map();
		this.processingGroups = new Set();
		connect().catch(console.error);
	}

	async isMediaGroupDuplicate(newMedia) {
		const newFileIds = newMedia.map((item) => item.media).sort();
		const tasks = await QueueTask.find({ status: { $ne: 'sent' } });
		return tasks.some((task) => {
			if (!task.media || task.media.length !== newMedia.length) return false;
			const taskFileIds = task.media.map((item) => item.media).sort();
			return newFileIds.every((id, index) => id === taskFileIds[index]);
		});
	}

	async isMediaDuplicate(fileId, chatId) {
		return !!(await QueueTask.findOne({
			'media.media': fileId, // Ищем по file_id
			chatId: chatId, // Опционально, если проверка в рамках одного чата
			status: { $ne: 'sent' },
		}));
	}

	async processMediaGroup(message, mediaGroupId, bot) {
		const receivedAt = Date.now();
		if (this.processingGroups.has(mediaGroupId)) {
			console.log(
				`[MEDIA GROUP] Медиагруппа ${mediaGroupId} уже обрабатывается.`
			);
			return;
		}
		this.processingGroups.add(mediaGroupId);

		try {
			console.log(`[MEDIA GROUP] Начало обработки медиагруппы ${mediaGroupId}`);

			// Ждём 3 секунды, чтобы собрать все сообщения группы
			let collectedCount;
			do {
				collectedCount = this.mediaGroups.get(mediaGroupId)?.length;
				await new Promise((resolve) => setTimeout(resolve, 3000));
			} while (collectedCount !== this.mediaGroups.get(mediaGroupId)?.length);

			const groupMedia = this.mediaGroups.get(mediaGroupId);
			if (!groupMedia || groupMedia.length === 0) {
				console.log(`[MEDIA GROUP] Медиагруппа ${mediaGroupId} пуста.`);
				return;
			}
			groupMedia.sort((first, second) => first.messageId - second.messageId);

			if (await processScheduledMessage(message, bot, groupMedia)) return;

			// Keep the editing delay only for albums entering the ordinary queue.
			const remainingCooldown = Number(SEND_COOLDOWN) - (Date.now() - receivedAt);
			if (remainingCooldown > 0) {
				await new Promise((resolve) => setTimeout(resolve, remainingCooldown));
			}

			console.log(
				`[MEDIA GROUP] Медиагруппа ${mediaGroupId} содержит ${groupMedia.length} файлов.`
			);

			// Проверка на дубликаты
			const exists = await QueueTask.findOne({
				mediaGroupId,
				status: { $ne: 'sent' },
			});
			if (exists || await this.isMediaGroupDuplicate(groupMedia)) {
				console.log(`[MEDIA GROUP] Медиагруппа ${mediaGroupId} уже в очереди.`);
				await this.cleanupMediaGroup(message, groupMedia, bot);
				return;
			}

			// Сохраняем медиагруппу в базу данных
			groupMedia.sort((first, second) => first.messageId - second.messageId);
			const task = new QueueTask({
				chatId: message.chat.id,
				media: groupMedia.map((item, position) => ({ ...item, position })),
				mediaGroupId,
			});
			await task.save();
			controlEvents.emit('changed');
			console.log(
				`[MEDIA GROUP] Медиагруппа ${mediaGroupId} сохранена в базу данных.`
			);

			// Отправляем уведомление
			const inlineKeyboard = Markup.inlineKeyboard([
				Markup.button.callback(
					'Удалить медиагруппу из очереди',
					`delete_from_queue_media_${mediaGroupId}`
				),
			]);
			await sendReply(
				message,
				`✅ Медиафайлы добавлены в очередь. В очереди: ${await this.getQueueCount()}.`,
				inlineKeyboard
			);
			console.log(
				`[MEDIA GROUP] Медиагруппа ${mediaGroupId} успешно обработана.`
			);
		} catch (error) {
			console.error(
				`[ERROR] Ошибка при обработке медиагруппы ${mediaGroupId}: ${error.message}`
			);
			await sendReply(message, '❌ Ошибка при обработке медиагруппы.');
		} finally {
			this.mediaGroups.delete(mediaGroupId);
			this.processingGroups.delete(mediaGroupId);
		}
	}

	async sendMessageFromQueue(bot, ADMIN_ID, sendMediaGroup, sendMessage) {
		if (getIsPaused()) {
			console.log('[PAUSE] Рассылка приостановлена');
			return { status: 'paused' };
		}

		const staleProcessingDate = new Date(Date.now() - 15 * 60 * 1000);
		const task = await QueueTask.findOneAndUpdate(
			{
				$or: [
					{ status: 'pending' },
					{ status: { $exists: false } },
					{
						status: 'processing',
						processingStartedAt: { $lt: staleProcessingDate },
					},
				],
			},
			{
				$set: {
					status: 'processing',
					processingStartedAt: new Date(),
				},
			},
			{ sort: { createdAt: 1 }, new: true }
		);
		if (!task) return { status: 'empty' };
		const markTaskSent = () =>
			QueueTask.updateOne(
				{ _id: task._id, status: 'processing' },
				{
					$set: { status: 'sent' },
					$unset: { processingStartedAt: '' },
				}
			);

		try {
			if (task.media.length > 1) {
				const sorted = orderedMedia(task.media);
				await sendMediaGroup(sorted, task.chatId);
				await markTaskSent();
				for (const mediaItem of sorted) {
					try {
						await bot.telegram.deleteMessage(task.chatId, mediaItem.messageId);
					} catch (error) {
						console.error(`[ERROR] Удаление: ${error.message}`);
					}
				}
			} else {
				const item = task.media[0];
				if (item.edited || customEmojiEntities(item.entities).length || customEmojiEntities(item.caption_entities).length) {
					await sendMessage(task.chatId, item.messageId, undefined, undefined, undefined, undefined, item);
				} else {
					await sendMessage(task.chatId, item.messageId);
				}
				await markTaskSent();
				try {
					await bot.telegram.deleteMessage(
						task.chatId,
						task.media[0].messageId
					);
				} catch (error) {
					console.error(`[ERROR] Удаление: ${error.message}`);
				}
			}

			await QueueTask.deleteOne({ _id: task._id, status: 'sent' });
			for (const id of task.sourceMessageIds || []) {
				if (!task.media.some((item) => item.messageId === id)) await bot.telegram.deleteMessage(task.chatId, id).catch(() => {});
			}
			controlEvents.emit('changed');
			sendReply(
				ADMIN_ID,
				`✅ Сообщение переслано! В очереди ${await QueueTask.countDocuments({ status: { $ne: 'sent' } })}`
			);
			return { status: 'sent' };
		} catch (error) {
			await QueueTask.updateOne(
				{ _id: task._id, status: 'processing' },
				{
					$set: { status: 'pending' },
					$unset: { processingStartedAt: '' },
				}
			);
			console.error(`[ERROR] Отправка: ${error.message}`);
			sendReply(ADMIN_ID, `❌ Ошибка: ${error.message}`);
			return { status: 'error', message: error.message };
		}
	}

	async addToQueue(task) {
		try {
			const newTask = new QueueTask(task);
			const saved = await newTask.save();
			controlEvents.emit('changed');
			return saved;
		} catch (error) {
			console.error('Ошибка добавления в очередь:', error);
			throw error;
		}
	}

	async removeFromQueue(messageId) {
		await QueueTask.deleteOne({ 'media.messageId': messageId });
	}

	async removeMediaGroupFromQueue(mediaGroupId) {
		await QueueTask.deleteOne({ mediaGroupId });
	}

	async getQueueCount() {
		return await QueueTask.countDocuments({ status: { $ne: 'sent' } });
	}

	async getQueue() {
		return await QueueTask.find({ status: { $ne: 'sent' } })
			.sort({ createdAt: 1 })
			.exec();
	}

	async updateTask(updatedTask) {
		try {
			await QueueTask.updateOne(
				{ _id: updatedTask._id },
				{ $set: { media: updatedTask.media } }
			);
			console.log(`[UPDATE] Задача ${updatedTask._id} обновлена.`);
		} catch (error) {
			console.error(`[ERROR] Ошибка обновления задачи: ${error.message}`);
			throw error;
		}
	}

	async cleanupMediaGroup(message, groupMedia, bot) {
		console.log(`[CLEANUP] Удаление дубликата медиагруппы.`);

		for (const mediaItem of groupMedia) {
			try {
				await bot.telegram.deleteMessage(message.chat.id, mediaItem.messageId);
				console.log(
					`[DELETE] Удалено сообщение медиагруппы: ${mediaItem.messageId}`
				);
			} catch (error) {
				console.error(
					`[ERROR] Ошибка при удалении ${mediaItem.messageId}: ${error.message}`
				);
			}
		}

		await sendReply(
			message,
			'❌ Медиагруппа уже в очереди. Сообщения удалены.'
		);
		console.log(`[CLEANUP] Медиагруппа успешно удалена.`);
	}

	async removeMediaGroupFromQueue(mediaGroupId) {
		const task = await QueueTask.findOneAndDelete({ mediaGroupId });
		return task;
	}
}

module.exports = QueueManager;
