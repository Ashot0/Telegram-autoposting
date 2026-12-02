const { getMediaType } = require('./getFileId');

const labels = { photo: 'фото', video: 'видео', document: 'документ', audio: 'аудио',
	animation: 'GIF', sticker: 'стикер', voice: 'голосовое сообщение', video_note: 'видеосообщение' };

module.exports = (message) => {
	const type = getMediaType(message);
	const label = labels[type] || (message.text ? 'текстовое сообщение' : 'сообщение');
	const content = (message.text || message.caption || '').replace(/\s+/g, ' ').trim();
	const parts = [`Получено: ${label}`, `сообщение №${message.message_id}`];
	if (message.media_group_id) parts.push(`альбом ${message.media_group_id}`);
	if (message[type]?.file_name) parts.push(message[type].file_name);
	if (content) parts.push(content.length > 120 ? `${content.slice(0, 120)}…` : content);
	return parts.join(' · ');
};
