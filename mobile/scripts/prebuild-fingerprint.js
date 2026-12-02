const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

module.exports = function prebuildFingerprint(root) {
	const config = fs.readFileSync(path.join(root, 'app.json'));
	const { expo } = JSON.parse(config);
	const assets = new Set([expo.icon, expo.web?.favicon, ...Object.values(expo.android?.adaptiveIcon || {}).filter((value) => typeof value === 'string' && value.startsWith('./'))].filter(Boolean));
	const hash = crypto.createHash('sha256').update('short-path:2').update(config);
	for (const asset of [...assets].sort()) hash.update(asset).update(fs.readFileSync(path.resolve(root, asset)));
	return hash.digest('hex');
};
