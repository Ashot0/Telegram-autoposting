const { sendReplyWithDeleteButton } = require('../services/Sends');
const { getFileId, getMediaType, getMediaDetails } = require('../utils/getFileId');

module.exports.processMediaGroup = async (
	message,
	mediaGroupId,
	queueManager,
	bot
) => {
	if (!queueManager.mediaGroups.has(mediaGroupId)) {
		queueManager.mediaGroups.set(mediaGroupId, []);
	}

	const group = queueManager.mediaGroups.get(mediaGroupId);
	if (group.some((item) => item.messageId === message.message_id)) return;
	group.push({
		type: getMediaType(message),
		media: getFileId(message),
		...getMediaDetails(message),
		messageId: message.message_id,
		caption: message.caption,
		caption_entities: message.caption_entities,
		show_caption_above_media: message.show_caption_above_media,
		has_media_spoiler: message.has_media_spoiler || false,
	});

	if (queueManager.mediaGroups.get(mediaGroupId).length === 1) {
		await queueManager.processMediaGroup(message, mediaGroupId, bot);
	}
};

module.exports.processMediaMessage = async (message, fileId, queueManager) => {
	await queueManager.addToQueue({
		chatId: message.chat.id,
		media: [
			{
				type: getMediaType(message),
				media: fileId,
				...getMediaDetails(message),
				messageId: message.message_id,
				caption: message.caption,
				caption_entities: message.caption_entities,
				show_caption_above_media: message.show_caption_above_media,
				has_media_spoiler: message.has_media_spoiler || false,
			},
		],
	});
	const queueCount = await queueManager.getQueueCount();
	await sendReplyWithDeleteButton(message, `✅ Медиафайл добавлен в очередь. В очереди: ${queueCount}.`);
};

module.exports.processTextMessage = async (message, queueManager) => {
	await queueManager.addToQueue({
		chatId: message.chat.id,
		media: [
			{
				type: 'text',
				messageId: message.message_id,
				text: message.text,
				entities: message.entities,
				caption: message.caption,
				caption_entities: message.caption_entities,
				show_caption_above_media: message.show_caption_above_media,
			},
		],
	});
	await sendReplyWithDeleteButton(message, '✅ Сообщение добавлено в очередь.');
};
