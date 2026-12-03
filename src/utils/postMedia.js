const crypto = require('node:crypto');

function scheduledMedia(task) {
	const data = task.messageData || {};
	if (Array.isArray(data.media) && data.media.length) return orderedMedia(data.media);
	return [{ type: data.isText ? 'text' : data.type || 'media', media: data.fileId,
		text: data.isText ? data.content || '' : undefined, caption: data.isText ? undefined : data.content || '',
		entities: data.entities, caption_entities: data.entities || data.captionEntities,
		messageId: data.messageId, thumbnail: data.thumbnail, fileName: data.fileName,
		fileSize: data.fileSize, duration: data.duration, edited: data.edited }];
}

function describeMedia(item) {
	const previewId = item.thumbnail || (['photo', 'sticker'].includes(item.type) ? item.media : null);
	return {
		type: item.type, text: item.text || item.caption || '', fileName: item.fileName || null,
		fileSize: item.fileSize || null, duration: item.duration || null, preview: Boolean(previewId),
		previewVersion: previewId ? crypto.createHash('sha256').update(previewId).digest('hex').slice(0, 12) : null,
		...(!item.media && item.type !== 'text' ? {
			unavailableReason: 'В старом посте не сохранён файл. Добавьте его заново через редактор.',
		} : {}),
	};
}

function orderedMedia(media) {
	const items = [...media];
	const positions = items.map((item) => item.position);
	const explicitOrder = positions.every((position) => Number.isSafeInteger(position) && position >= 0) &&
		new Set(positions).size === items.length;
	if (explicitOrder) return items.sort((a, b) => a.position - b.position);
	if (items.every((item) => Number.isSafeInteger(item.messageId) && item.messageId > 0)) {
		return items.sort((a, b) => a.messageId - b.messageId);
	}
	return items;
}

module.exports = { scheduledMedia, describeMedia, orderedMedia };
