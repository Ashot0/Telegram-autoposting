const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const zlib = require('node:zlib');
const { png } = require('../mobile/scripts/generate-icons');
const fingerprint = require('../mobile/scripts/prebuild-fingerprint');

function readPng(bytes) {
	assert.deepEqual(bytes.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
	const chunks = []; let width, height;
	for (let offset = 8; offset < bytes.length;) {
		const length = bytes.readUInt32BE(offset), type = bytes.toString('ascii', offset + 4, offset + 8);
		if (type === 'IHDR') { width = bytes.readUInt32BE(offset + 8); height = bytes.readUInt32BE(offset + 12); }
		if (type === 'IDAT') chunks.push(bytes.subarray(offset + 8, offset + 8 + length));
		offset += length + 12;
	}
	const raw = zlib.inflateSync(Buffer.concat(chunks));
	assert.equal(raw.length, (width * 4 + 1) * height);
	return { width, height, pixel: (x, y) => [...raw.subarray(y * (width * 4 + 1) + 1 + x * 4, y * (width * 4 + 1) + 5 + x * 4)] };
}

test('frog app assets contain valid PNGs, adaptive transparency and themed cutouts', () => {
	const assets = path.resolve(__dirname, '../mobile/assets');
	for (const file of ['icon.png', 'android-icon-foreground.png', 'android-icon-background.png', 'android-icon-monochrome.png']) {
		const image = readPng(fs.readFileSync(path.join(assets, file)));
		assert.equal(image.width, 1024); assert.equal(image.height, 1024);
	}
	assert.deepEqual(readPng(png(64)).pixel(0, 0), [16, 26, 22, 255]);
	assert.deepEqual(readPng(png(64)).pixel(32, 32), [199, 219, 138, 255]);
	assert.equal(readPng(png(64, 'foreground')).pixel(0, 0)[3], 0);
	const mask = readPng(png(100, 'monochrome'));
	assert.equal(mask.pixel(50, 50)[3], 255);
	assert.equal(mask.pixel(34, 34)[3], 0, 'eyes remain holes in the monochrome icon');
});

test('Windows icon contains all seven PNG sizes for executable, taskbar and installer', () => {
	const icon = fs.readFileSync(path.resolve(__dirname, '../desktop/icon.ico'));
	assert.equal(icon.readUInt16LE(2), 1); assert.equal(icon.readUInt16LE(4), 7);
	const sizes = [16, 24, 32, 48, 64, 128, 256];
	for (let index = 0; index < sizes.length; index++) {
		const entry = 6 + index * 16, size = icon.readUInt32LE(entry + 8), offset = icon.readUInt32LE(entry + 12);
		const image = readPng(icon.subarray(offset, offset + size));
		assert.equal(image.width, sizes[index]); assert.equal(image.height, sizes[index]);
	}
});

test('Android prebuild fingerprint changes with icon contents and config, independently of drive mapping', (t) => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopost-icon-test-'));
	t.after(() => { assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir()) + path.sep)); fs.rmSync(dir, { recursive: true, force: true }); });
	fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ expo: { icon: './icon.png' } }));
	fs.writeFileSync(path.join(dir, 'icon.png'), 'first');
	const first = fingerprint(dir); assert.equal(fingerprint(dir), first);
	fs.writeFileSync(path.join(dir, 'icon.png'), 'changed');
	assert.notEqual(fingerprint(dir), first);
	const second = fingerprint(dir);
	fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ expo: { icon: './icon.png', name: 'new' } }));
	assert.notEqual(fingerprint(dir), second);
});
