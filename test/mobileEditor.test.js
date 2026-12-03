const test = require('node:test');
const assert = require('node:assert/strict');
const loadMobile = require('../test-support/loadMobile.cjs');

const native = { Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View', StyleSheet: { create: (value) => value }, Platform: { OS: 'android' } };
const find = (node, predicate) => {
	if (!node || typeof node !== 'object') return null;
	if (predicate(node)) return node;
	for (const child of [node.props?.children].flat(Infinity)) { const result = find(child, predicate); if (result) return result; }
	return null;
};

test('mobile editor preserves captions while reordering and submits a versioned draft', async () => {
	const values = [], calls = [];
	let cursor = 0, closed = false;
	const { PostEditor } = loadMobile('mobile/src/components/PostEditor.tsx', {
		react: { useState(initial) { const index = cursor++; if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
			return [values[index], (value) => { values[index] = typeof value === 'function' ? value(values[index]) : value; }]; } },
		'react-native': native, 'expo-file-system': {}, 'expo/fetch': {},
		'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
		'../control': { useControl: () => ({ session: {}, updatePost: async (...args) => calls.push(args) }) },
		'./Kit': { Button: 'Button' }, './QueueMediaStrip': { mediaLabel: (type) => type },
	});
	const task = { id: 'a'.repeat(24), editVersion: 2, items: [{ type: 'photo', text: 'first' }, { type: 'video', text: 'second' }] };
	const render = () => { cursor = 0; return PostEditor({ task, collection: 'queue', onClose: () => { closed = true; } }); };
	let tree = render();
	assert.equal(tree.props.animationType, 'none');
	find(tree, (node) => node.type === 'TextInput').props.onChangeText('changed');
	tree = render();
	find(tree, (node) => node.type === 'Button' && node.props.title === 'Вниз').props.onPress();
	tree = render();
	await find(tree, (node) => node.type === 'Button' && node.props.title === 'Сохранить изменения').props.onPress();
	assert.equal(calls[0][0], task.id); assert.equal(calls[0][1], 'queue'); assert.equal(calls[0][2].editVersion, 2);
	assert.deepEqual(calls[0][2].items.map((item) => item.index), [1, 0]);
	assert.equal(calls[0][2].items[1].text, 'changed'); assert.equal(task.items[0].text, 'first'); assert.equal(closed, true);
});

test('mobile draft utilities validate future dates and never mutate incoming post data', () => {
	const utils = loadMobile('mobile/src/postEditor.ts', { 'expo-file-system': {}, 'expo/fetch': {}, 'react-native': native });
	const task = { items: [{ type: 'photo', text: 'caption' }, { type: 'video', text: '' }] };
	const draft = utils.draftItems(task); const moved = utils.moveItem(draft, 1, -1);
	assert.equal(moved[0].type, 'video'); assert.equal(task.items[0].type, 'photo');
	assert.equal(utils.moveItem(draft, 0, -1), draft);
	const date = utils.futureDate('2099-12-02 15:30'); assert.equal(utils.localDate(date), '2099-12-02 15:30');
	for (const value of ['2000-01-01 12:00', '2099-02-31 12:00', '2099-12-02 99:30', 'tomorrow']) assert.throws(() => utils.futureDate(value));
});
