const { format } = require('node:util');

const entries = [];
let sequence = 0;

function captureConsole() {
	for (const level of ['log', 'info', 'warn', 'error']) {
		const original = console[level].bind(console);
		console[level] = (...args) => {
			entries.push({
				id: ++sequence,
				at: new Date().toISOString(),
				level,
				message: format(...args).slice(0, 2000),
			});
			if (entries.length > 500) entries.shift();
			original(...args);
		};
	}
}

function getLogs(after = 0) {
	return entries.filter((entry) => entry.id > after).slice(-100);
}

module.exports = { captureConsole, getLogs };
