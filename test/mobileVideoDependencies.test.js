const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const loadMobile = require('../test-support/loadMobile.cjs');

test('native video resolves its directly declared SDK dependency without requiring a DOM bundle', () => {
	const root = path.resolve(__dirname, '../mobile');
	const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
	const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
	const recommended = require('../mobile/node_modules/expo/bundledNativeModules.json')['@expo/dom-webview'];
	assert.equal(pkg.dependencies['@expo/dom-webview'], recommended);
	assert.equal(lock.packages[''].dependencies['@expo/dom-webview'], recommended);
	assert.equal(lock.packages['node_modules/@expo/dom-webview'].version, '57.0.1');
	const source = path.join(root, 'src/components/VideoPlayer.tsx');
	assert.ok(createRequire(source).resolve('@expo/dom-webview'));
	assert.doesNotMatch(fs.readFileSync(source, 'utf8'), /^['"]use dom['"]/m);
});

test('web playback remains a regular browser video component', () => {
	const { default: VideoPlayer } = loadMobile('mobile/src/components/VideoPlayer.web.tsx');
	const view = VideoPlayer({ uri: 'blob:preview', onError: async () => {} });
	assert.equal(view.type, 'video'); assert.equal(view.props.controls, true); assert.equal(view.props.src, 'blob:preview');
});

test('local video documents reject executable input and exclude remote network access', () => {
	const { videoDocument } = loadMobile('mobile/src/videoDocument.ts');
	assert.throws(() => videoDocument('\"><script>alert(1)</script>'));
	const html = videoDocument('dmlkZW8=');
	assert.match(html, /default-src 'none'/); assert.match(html, /media-src data:/);
	assert.match(html, /controls playsinline/); assert.doesNotMatch(html, /https?:\/\//);
});
