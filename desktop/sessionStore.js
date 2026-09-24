const fs = require('node:fs/promises');
const path = require('node:path');

function createSessionStore(directory, safeStorage) {
	const file = path.join(directory, 'connection.bin');
	const requireEncryption = () => {
		if (!safeStorage.isEncryptionAvailable() ||
			(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
			throw new Error('Защищённое хранилище недоступно на этом компьютере.');
		}
	};
	return {
		async load() {
			let encrypted;
			try { encrypted = await fs.readFile(file); }
			catch (error) {
				if (error.code === 'ENOENT') return null;
				throw error;
			}
			requireEncryption();
			try { return JSON.parse(safeStorage.decryptString(encrypted)); }
			catch { throw new Error('Не удалось прочитать сохранённое подключение. Подключитесь заново.'); }
		},
		async save(credentials) {
			requireEncryption();
			const encrypted = safeStorage.encryptString(JSON.stringify(credentials));
			await fs.mkdir(directory, { recursive: true });
			const temp = `${file}.tmp`;
			await fs.writeFile(temp, encrypted, { mode: 0o600 });
			try { await fs.rename(temp, file); }
			catch (error) { await fs.rm(temp, { force: true }); throw error; }
		},
		async clear() {
			await fs.rm(file, { force: true });
			await fs.rm(`${file}.tmp`, { force: true });
		},
	};
}

module.exports = createSessionStore;
