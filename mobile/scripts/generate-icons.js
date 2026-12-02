const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const colors = { background: [16, 26, 22, 255], frog: [199, 219, 138, 255], ink: [32, 45, 22, 255], clear: [0, 0, 0, 0] };
const crcTable = Array.from({ length: 256 }, (_, value) => {
	for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
	return value >>> 0;
});
function chunk(type, data) {
	const name = Buffer.from(type);
	let crc = 0xffffffff;
	for (const byte of Buffer.concat([name, data])) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
	const result = Buffer.alloc(data.length + 12);
	result.writeUInt32BE(data.length); name.copy(result, 4); data.copy(result, 8);
	result.writeUInt32BE((crc ^ 0xffffffff) >>> 0, result.length - 4);
	return result;
}
function roundedRect(x, y, left, top, width, height, radius) {
	const dx = Math.max(left + radius - x, 0, x - (left + width - radius));
	const dy = Math.max(top + radius - y, 0, y - (top + height - radius));
	return x >= left && x <= left + width && y >= top && y <= top + height && dx * dx + dy * dy <= radius * radius;
}
function ellipse(x, y, cx, cy, rx, ry) { return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1; }

// Rasterize the existing PondMark geometry, rather than generating a different logo.
function pixel(x, y, variant) {
	if (variant === 'background') return colors.background;
	const scale = variant === 'foreground' || variant === 'monochrome' ? .8 : 1;
	x = (x - .5) / scale + .5; y = (y - .5) / scale + .5;
	const head = roundedRect(x, y, .12, .3, .76, .55, .26);
	const eyes = roundedRect(x, y, .19, .17, .23, .27, .115) || roundedRect(x, y, .59, .17, .23, .27, .115);
	const pupils = ellipse(x, y, .305, .305, .0375, .055) || ellipse(x, y, .705, .305, .0375, .055);
	const smile = y >= .605 && ellipse(x, y, .5, .605, .135, .065) && !ellipse(x, y, .5, .605, .115, .042);
	if (pupils || smile) return variant === 'monochrome' ? colors.clear : colors.ink;
	if (head || eyes) return colors.frog;
	return variant === 'foreground' || variant === 'monochrome' ? colors.clear : colors.background;
}
function png(size, variant = 'icon') {
	const raw = Buffer.alloc((size * 4 + 1) * size);
	const samples = 4;
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const sum = [0, 0, 0, 0];
		for (let sy = 0; sy < samples; sy++) for (let sx = 0; sx < samples; sx++) {
			const color = pixel((x + (sx + .5) / samples) / size, (y + (sy + .5) / samples) / size, variant);
			const alpha = color[3] / 255;
			for (let channel = 0; channel < 3; channel++) sum[channel] += color[channel] * alpha;
			sum[3] += color[3];
		}
		const offset = y * (size * 4 + 1) + 1 + x * 4;
		const alpha = sum[3] / (samples * samples);
		for (let channel = 0; channel < 3; channel++) raw[offset + channel] = alpha ? Math.round(sum[channel] * 255 / sum[3]) : 0;
		raw[offset + 3] = Math.round(alpha);
	}
	const header = Buffer.alloc(13); header.writeUInt32BE(size); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
	return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function ico() {
	const sizes = [16, 24, 32, 48, 64, 128, 256];
	const images = sizes.map((size) => png(size));
	const header = Buffer.alloc(6 + sizes.length * 16); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
	let offset = header.length;
	sizes.forEach((size, index) => {
		const entry = 6 + index * 16; header[entry] = header[entry + 1] = size === 256 ? 0 : size;
		header.writeUInt16LE(1, entry + 4); header.writeUInt16LE(32, entry + 6);
		header.writeUInt32LE(images[index].length, entry + 8); header.writeUInt32LE(offset, entry + 12);
		offset += images[index].length;
	});
	return Buffer.concat([header, ...images]);
}
function generate() {
	const assets = path.resolve(__dirname, '../assets');
	for (const [name, variant] of [['icon.png', 'icon'], ['android-icon-foreground.png', 'foreground'], ['android-icon-background.png', 'background'], ['android-icon-monochrome.png', 'monochrome']]) fs.writeFileSync(path.join(assets, name), png(1024, variant));
	fs.writeFileSync(path.join(assets, 'favicon.png'), png(64));
	fs.writeFileSync(path.resolve(__dirname, '../../desktop/icon.ico'), ico());
}

if (require.main === module) generate();
module.exports = { png, ico, generate };
