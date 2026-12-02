const test = require('node:test');
const assert = require('node:assert/strict');
const loadMobile = require('../test-support/loadMobile.cjs');

function media(platform, response) {
	const files = [], calls = [];
	class File {
		constructor(_path, name) { this.uri = `file:///cache/${name}`; this.exists = false; files.push(this); }
		create() { this.exists = true; }
		write(bytes) { this.bytes = bytes; }
		async base64() { return Buffer.from(this.bytes).toString('base64'); }
		delete() { this.exists = false; }
	}
	const api = loadMobile('mobile/src/media.ts', {
		'react-native': { Platform: { OS: platform } }, 'expo-file-system': { File, Paths: { cache: 'cache' } },
		'expo/fetch': { fetch: async (...args) => { calls.push(args); return response; } },
	});
	return { ...api, files, calls };
}

test('native photos are authenticated, downloaded to local files and cleaned up on close', async () => {
	const m = media('android', new Response(Buffer.from([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }));
	const result = await m.prepareMedia('https://control.invalid/photo', 'token', false, new AbortController().signal);
	assert.equal(m.calls[0][1].headers.Authorization, 'Bearer token');
	assert.equal(m.calls[0][1].redirect, 'error');
	assert.match(result.uri, /^file:\/\//);
	assert.equal(result.uri.includes('token'), false);
	assert.deepEqual([...m.files[0].bytes], [1, 2, 3]);
	result.dispose(); assert.equal(m.files[0].exists, false);
});

test('native video opens locally in the player without a share-sheet dependency', async () => {
	const m = media('android', new Response('video', { headers: { 'content-type': 'video/mp4' } }));
	const result = await m.prepareMedia('https://control.invalid/video', 'token', true, new AbortController().signal);
  assert.match(result.uri, /^file:\/\/.*\.html$/);
  assert.match(m.files[1].bytes, /<video.*controls playsinline/);
  assert.ok(m.files[1].bytes.includes(`data:video/mp4;base64,${Buffer.from('video').toString('base64')}`));
  const { default: VideoPlayer } = loadMobile('mobile/src/components/VideoPlayer.tsx', { '@expo/dom-webview': { WebView: 'NativeWebView' } });
  let errors = 0;
  const view = VideoPlayer({ uri: result.uri, onError: async () => { errors++; } });
  assert.equal(view.type, 'NativeWebView');
  assert.equal(view.props.source.uri, result.uri);
  assert.equal(view.props.useExpoModulesBridge, false);
  view.props.onMessage({ nativeEvent: { data: 'video-error' } });
  assert.equal(errors, 1);
  result.dispose(); assert.ok(m.files.every((file) => !file.exists));
});

test('web previews revoke object URLs and reject invalid formats, errors and aborted requests', async (t) => {
	const revoked = [];
	t.mock.method(URL, 'createObjectURL', () => 'blob:preview');
	t.mock.method(URL, 'revokeObjectURL', (value) => revoked.push(value));
	const m = media('web', new Response('image', { headers: { 'content-type': 'image/png' } }));
	const result = await m.prepareMedia('https://control.invalid/photo', 'token', false, new AbortController().signal);
	assert.equal(result.uri, 'blob:preview'); result.dispose(); assert.deepEqual(revoked, ['blob:preview']);
	const failed = media('android', new Response(JSON.stringify({ error: 'Missing file' }), { status: 404 }));
	await assert.rejects(failed.prepareMedia('https://control.invalid/photo', 'token', false, new AbortController().signal), /Missing file/);
	const invalid = media('android', new Response('html', { headers: { 'content-type': 'text/html' } }));
	await assert.rejects(invalid.prepareMedia('https://control.invalid/photo', 'token', false, new AbortController().signal));
	const aborted = new AbortController(); aborted.abort();
	const canceled = media('android', new Response('image', { headers: { 'content-type': 'image/jpeg' } }));
	await assert.rejects(canceled.prepareMedia('https://control.invalid/photo', 'token', false, aborted.signal));
	assert.equal(canceled.files.length, 0);
});

test('the settings header closes the route instead of stacking another settings screen', () => {
	for (const canGoBack of [true, false]) {
		const calls = [];
		const { default: Settings } = loadMobile('mobile/src/app/settings.tsx', {
			'react-native': { Alert: {}, Pressable: 'Pressable', Text: 'Text', View: 'View', StyleSheet: { create: (value) => value } },
			'expo-router': { router: { canGoBack: () => canGoBack, back: () => calls.push('back'), replace: (path) => calls.push(path) } },
			'@expo/vector-icons': { Ionicons: 'Icon' }, '../components/Kit': { Screen: 'Screen', Panel: 'Panel', Button: 'Button' },
			'../control': { useControl: () => ({ session: null, disconnect() {} }) },
		});
		const screen = Settings();
		screen.props.right.props.onPress();
		assert.deepEqual(calls, [canGoBack ? 'back' : '/']);
	}
});

test('mobile scheduled albums display authenticated thumbnails and open full media from the scheduled collection', () => {
	const session = { baseUrl: 'https://control.invalid', token: 'secret' };
	const selected = [];
	const { QueueMediaStrip } = loadMobile('mobile/src/components/QueueMediaStrip.tsx', {
		react: { useState: (initial) => [initial === null ? 0 : initial, (value) => selected.push(value)] },
		'react-native': { View: 'View', ScrollView: 'ScrollView', Image: 'Image', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: (value) => value } },
		'@expo/vector-icons': { Ionicons: 'Icon' }, '../control': { useControl: () => ({ session }) }, './MediaViewer': { MediaViewer: 'MediaViewer' },
	});
	const task = { id: 'a'.repeat(24), items: [{ type: 'photo', preview: true, previewVersion: 'one' }] };
	for (const type of ['photo', 'video']) {
		task.items[0].type = type;
		const view = QueueMediaStrip({ task, collection: 'scheduled' });
		const children = view.props.children;
		const viewer = children.find((node) => node?.type === 'MediaViewer');
		assert.equal(viewer.props.uri, `${session.baseUrl}/api/control/scheduled/${task.id}/media/0/${type === 'photo' ? 'preview?full=1' : 'file'}`);
		assert.equal(viewer.props.token, 'secret');
		assert.equal(viewer.props.isVideo, type === 'video');
		const tileElement = children[0].props.children[0];
		const tile = tileElement.type(tileElement.props);
		const image = tile.props.children[0];
		assert.equal(image.props.source.headers.Authorization, 'Bearer secret');
		assert.equal(image.props.source.uri, `${session.baseUrl}/api/control/scheduled/${task.id}/media/0/preview?v=one`);
		tile.props.onPress(); assert.equal(selected.at(-1), 0);
	}
});
