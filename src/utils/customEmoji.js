function customEmojiEntities(entities) {
	return (entities || []).filter((entity) => entity.type === 'custom_emoji');
}

module.exports = { customEmojiEntities };
