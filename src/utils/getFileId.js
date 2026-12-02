const MEDIA_TYPES = [
	'photo',
	'video',
	'document',
	'audio',
	'animation',
	'sticker',
	'voice',
	'video_note',
];

function getMediaType(message) {
	return MEDIA_TYPES.find((type) => message[type]);
}

// Функция для получения fileId медиафайлов
function getFileId(message) {
	const mediaType = getMediaType(message);
	if (!mediaType) return null;
	const mediaContent = message[mediaType];
	return Array.isArray(mediaContent)
		? mediaContent[mediaContent.length - 1].file_id
		: mediaContent.file_id;
}

function getMediaDetails(message) {
	const type = getMediaType(message);
	const content = message[type];
	const photoPreview = type === 'photo'
		? content.findLast((size) => size.width <= 640) || content[0] : null;
	const videoCover = Array.isArray(content?.cover)
		? content.cover.findLast((size) => size.width <= 640) || content.cover[0] : null;
	return {
		thumbnail: photoPreview?.file_id || content?.thumbnail?.file_id || videoCover?.file_id,
		fileName: content?.file_name || (type === 'audio'
			? [content?.performer, content?.title].filter(Boolean).join(' — ') || undefined : undefined),
		fileSize: Array.isArray(content) ? content.at(-1)?.file_size : content?.file_size,
		duration: content?.duration,
	};
}

module.exports = {
	getFileId,
	getMediaType,
	getMediaDetails,
};
