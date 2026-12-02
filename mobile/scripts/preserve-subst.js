const fs = require('node:fs');
const path = require('node:path');

const original = fs.promises.realpath.bind(fs.promises);
const physical = path.resolve(process.env.AUTOPOST_SOURCE_ROOT || '');
const mapped = path.resolve(process.env.AUTOPOST_MAPPED_ROOT || '');
fs.promises.realpath = async (...args) => {
	const resolved = await original(...args);
	if (typeof resolved !== 'string') return resolved;
	if (resolved.toLowerCase() === physical.toLowerCase()) return mapped;
	return resolved.toLowerCase().startsWith(`${physical.toLowerCase()}\\`)
		? mapped + resolved.slice(physical.length) : resolved;
};
