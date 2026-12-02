const { setTimeout: delay } = require('node:timers/promises');

const networkCodes = new Set(['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'EAI_AGAIN', 'ENOTFOUND']);

module.exports = async function launchBot(bot, onReady, onUnavailable) {
	let retryDelay = 5000;
	while (true) {
		try {
			await bot.launch(onReady);
			return;
		} catch (error) {
			onUnavailable();
			const code = error.code || error.cause?.code;
			if (error.name !== 'FetchError' && !networkCodes.has(code) &&
				code !== 429 && !(code >= 500 && code <= 599)) throw error;
			const wait = Math.max(retryDelay, (error.parameters?.retry_after || 0) * 1000);
			console.warn(`[START] Telegram недоступний (${code || error.name}). Повтор через ${wait / 1000} с.`);
			await delay(wait);
			retryDelay = Math.min(retryDelay * 2, 30000);
		}
	}
};
