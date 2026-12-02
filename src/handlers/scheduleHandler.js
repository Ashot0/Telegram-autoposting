const { scheduleMessage } = require('../utils/scheduler');

const processScheduledMessage = async (message, bot, media) => {
	const dateRegex = /(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})/;
	const scheduledItem = media?.find((item) => dateRegex.test(item.caption || ''));
	if (media && !scheduledItem) return false;
	if (scheduledItem) {
		message = { ...message, message_id: scheduledItem.messageId,
			caption: scheduledItem.caption, caption_entities: scheduledItem.caption_entities };
	}
	const captionOrText = message.caption || message.text || '';
	const match = captionOrText.match(dateRegex);

	if (match) {
		await scheduleMessage(message, match, bot, media);
		return true;
	}
	return false;
};

module.exports = { processScheduledMessage };
