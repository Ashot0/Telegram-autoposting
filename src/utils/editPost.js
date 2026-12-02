function invalid(message) { throw Object.assign(new Error(message), { status: 400 }); }

function editPost(original, input, uploads) {
	if (!Array.isArray(input) || input.length > 10 || !input.length) invalid('Пост должен содержать от 1 до 10 элементов.');
	const used = new Set();
	const media = input.map((entry, position) => {
		if (!entry || typeof entry !== 'object') invalid('Некорректный элемент поста.');
		const key = entry.uploadId ? `upload:${entry.uploadId}` : `index:${entry.index}`;
		if (used.has(key)) invalid('Один файл нельзя добавить дважды.');
		used.add(key);
		let item;
		if (entry.uploadId) item = uploads.get(entry.uploadId)?.item;
		else if (Number.isSafeInteger(entry.index) && entry.index >= 0) item = original[entry.index];
		else if (entry.type === 'text') item = { type: 'text', messageId: original[0]?.messageId };
		if (!item) invalid('Файл больше недоступен. Откройте редактор заново.');
		if (typeof entry.text !== 'string') invalid('Подпись должна быть текстом.');
		const text = entry.text;
		if (text.length > (item.type === 'text' ? 4096 : 1024)) invalid('Слишком длинный текст или подпись.');
		if (['sticker', 'video_note'].includes(item.type) && text) invalid('Стикеры и видеосообщения не поддерживают подписей.');
		const result = { ...item, position, edited: true };
		if (item.type === 'text') {
			if (!text.trim()) invalid('Текст поста не может быть пустым.');
			if (text !== item.text) result.entities = [];
			result.text = text;
		} else {
			if (text !== (item.caption || item.text || '')) result.caption_entities = [];
			result.caption = text;
			delete result.text;
		}
		return result;
	});
	if (media.length > 1) {
		const types = media.map((item) => item.type);
		if (!types.every((type) => ['photo', 'video'].includes(type)) &&
			!types.every((type) => type === 'audio') && !types.every((type) => type === 'document')) {
			invalid('Альбом может содержать фото и видео вместе, только аудио или только документы.');
		}
	}
	return media;
}

module.exports = editPost;
