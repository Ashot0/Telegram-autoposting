const test = require('node:test');
const assert = require('node:assert/strict');
const loadMobile = require('../test-support/loadMobile.cjs');

const native = { Pressable: 'Pressable', View: 'View', Text: 'Text', ScrollView: 'ScrollView', RefreshControl: 'RefreshControl', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: (styles) => styles } };
const common = { 'react-native': native, '@expo/vector-icons': { Ionicons: 'Icon' }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) } };
function find(node, predicate) {
	if (!node || typeof node !== 'object') return null;
	if (predicate(node)) return node;
	for (const child of [node.props?.children].flat(Infinity)) { const found = find(child, predicate); if (found) return found; }
	return null;
}

test('mobile buttons and cards render directly without animated wrappers or press effects', () => {
	const { Button, Panel } = loadMobile('mobile/src/components/Kit.tsx', {
		...common, 'expo-linear-gradient': { LinearGradient: 'Gradient' }, 'expo-router': { router: {} }, '../control': {},
	});
	let presses = 0;
	const button = Button({ title: 'Сохранить', onPress: () => { presses++; } });
	assert.equal(button.type, 'Pressable');
	assert.equal(button.props.onPressIn, undefined); assert.equal(button.props.onPressOut, undefined);
	button.props.onPress(); assert.equal(presses, 1);
	assert.equal(Panel({ children: 'content' }).type, 'View');
});

test('mobile stack and tab transitions are disabled', () => {
	const Stack = Object.assign(() => {}, { Protected: 'Protected', Screen: 'Screen' });
	const { default: Root } = loadMobile('mobile/src/app/_layout.tsx', {
		...common, 'expo-router': { Stack }, 'react-native-safe-area-context': { SafeAreaProvider: 'SafeAreaProvider' },
		'expo-status-bar': { StatusBar: 'StatusBar' }, '../control': { ControlProvider: 'Provider', useControl: () => ({ restoring: false, session: {} }) },
	});
	const navigation = find(Root(), (node) => typeof node.type === 'function' && node.type.name === 'Navigation');
	const stack = find(navigation.type(), (node) => node.type === Stack);
	assert.equal(stack.props.screenOptions.animation, 'none');
	const Tabs = Object.assign(() => {}, { Screen: 'Screen' });
	const { default: TabsLayout } = loadMobile('mobile/src/app/(tabs)/_layout.tsx', { ...common, 'expo-router': { Tabs } });
	assert.equal(TabsLayout().props.screenOptions({ route: { name: 'index' } }).animation, 'none');
});

test('mobile media viewer opens without a modal animation', () => {
	const { MediaViewer } = loadMobile('mobile/src/components/MediaViewer.tsx', {
		...common, 'react-native': { ...native, Modal: 'Modal', Image: 'Image' },
		react: { useState: (initial) => [initial, () => {}], useEffect() {} },
		'../media': {}, './VideoPlayer': { default: 'Player' },
	});
	const modal = MediaViewer({ uri: 'file:///preview', token: 'secret', isVideo: false, title: 'Фото', onClose() {} });
	assert.equal(modal.props.animationType, 'none');
});
