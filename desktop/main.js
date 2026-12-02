const { app, BrowserWindow, dialog, ipcMain, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const createSessionStore = require('./sessionStore');

let connection = null;
let sessionStore;

function validateUrl(value) {
	const url = new URL(value);
	const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
	if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
		url.username || url.password || url.search || url.hash || url.pathname !== '/') {
		throw new Error('Укажите HTTPS-адрес сервера без пути /api/control/status. HTTP допустим только для localhost.');
	}
	return url.origin;
}

async function request(baseUrl, token, method, endpoint, body, timeout = 10000) {
	const response = await fetch(`${baseUrl}/api/control${endpoint}`, {
		method,
		headers: {
			Authorization: `Bearer ${token}`,
			...(body ? { 'Content-Type': 'application/json' } : {}),
		},
		body: body ? JSON.stringify(body) : undefined,
		redirect: 'error',
		signal: AbortSignal.timeout(timeout),
	});
	let data;
	try {
		data = JSON.parse(await response.text());
	} catch {
		if (response.status === 404) {
			throw new Error('На сервере нет API управления (/api/control/status, HTTP 404). Разверните версию бота с API и задайте CONTROL_API_TOKEN на сервере.');
		}
		throw new Error(`Сервер вернул HTTP ${response.status} вместо JSON на /api/control${endpoint}. Проверьте адрес сервера и его настройки.`);
	}
	if (!response.ok) throw new Error(data.error || `Ошибка HTTP ${response.status}`);
	return data;
}

ipcMain.handle('control:connect', async (_event, address, token) => {
	const baseUrl = validateUrl(address);
	if (typeof token !== 'string' || !token.trim()) throw new Error('Введите токен доступа.');
	const credentials = { baseUrl, token: token.trim() };
	const status = await request(baseUrl, credentials.token, 'GET', '/status');
	await sessionStore.save(credentials);
	connection = credentials;
	return status;
});

ipcMain.handle('control:restore', async () => {
	const saved = await sessionStore.load();
	if (!saved) return null;
	if (typeof saved.baseUrl !== 'string' || typeof saved.token !== 'string' || !saved.token.trim()) {
		throw new Error('Сохранённое подключение повреждено. Подключитесь заново.');
	}
	connection = { baseUrl: validateUrl(saved.baseUrl), token: saved.token };
	return { baseUrl: connection.baseUrl };
});

ipcMain.handle('control:disconnect', async () => {
	await sessionStore.clear();
	connection = null;
});

ipcMain.handle('control:preview', async (_event, taskId, index, collection = 'queue', full = false) => {
	if (!connection || typeof taskId !== 'string' || !/^[a-f\d]{24}$/i.test(taskId) ||
		!Number.isSafeInteger(index) || index < 0 || index > 99 ||
		!['queue', 'scheduled'].includes(collection)) return null;
	try {
		const response = await fetch(`${connection.baseUrl}/api/control/${collection}/${taskId}/media/${index}/preview${full ? '?full=1' : ''}`, {
			headers: { Authorization: `Bearer ${connection.token}` },
			redirect: 'error',
			signal: AbortSignal.timeout(full ? 35000 : 12000),
		});
		if (!response.ok) {
			if (full) { const data = await response.json().catch(() => ({})); throw new Error(data.error || `Не удалось открыть фото (HTTP ${response.status}).`); }
			return null;
		}
		const type = response.headers.get('content-type')?.split(';')[0];
		if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type)) return null;
		const limit = (full ? 20 : 3) * 1024 * 1024;
		if (Number(response.headers.get('content-length')) > limit) return null;
		const data = Buffer.from(await response.arrayBuffer());
		if (data.length > limit) return null;
		return `data:${type};base64,${data.toString('base64')}`;
	} catch (error) { if (full) throw error; return null; }
});

function validPost(collection, id) {
	if (!['queue', 'scheduled'].includes(collection) || typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id)) throw new Error('Некорректный пост.');
	if (!connection) throw new Error('Сначала подключитесь к серверу.');
}

ipcMain.handle('control:edit', (_event, collection, id, changes) => {
	validPost(collection, id);
	return request(connection.baseUrl, connection.token, 'PATCH', `/${collection}/${id}`, changes);
});
ipcMain.handle('control:delete', (_event, collection, id) => {
	validPost(collection, id);
	return request(connection.baseUrl, connection.token, 'DELETE', `/${collection}/${id}`);
});
ipcMain.handle('control:upload', async (event, remaining) => {
	if (!connection || !Number.isSafeInteger(remaining) || remaining < 1 || remaining > 10) throw new Error('Добавление файлов недоступно.');
	const active = connection;
	const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { properties: ['openFile', 'multiSelections'] });
	if (canceled) return [];
	if (filePaths.length > remaining) throw new Error('В одном посте может быть до 10 файлов.');
	const uploaded = [];
	for (const filePath of filePaths) {
		if ((await fs.stat(filePath)).size > 20 * 1024 * 1024) throw new Error('Файл превышает 20 МБ.');
		if (connection !== active) throw new Error('Подключение изменилось. Откройте редактор заново.');
		const response = await fetch(`${active.baseUrl}/api/control/uploads?name=${encodeURIComponent(path.basename(filePath))}`, {
			method: 'POST', headers: { Authorization: `Bearer ${active.token}`, 'Content-Type': 'application/octet-stream' },
			body: await fs.readFile(filePath), redirect: 'error', signal: AbortSignal.timeout(60000),
		});
		const result = await response.json();
		if (!response.ok) throw new Error(result.error || 'Не удалось добавить файл.');
		uploaded.push(result);
	}
	return uploaded;
});

ipcMain.handle('control:video', async (_event, taskId, index, collection = 'queue') => {
	if (!connection || typeof taskId !== 'string' || !/^[a-f\d]{24}$/i.test(taskId) ||
		!Number.isSafeInteger(index) || index < 0 || index > 99 ||
		!['queue', 'scheduled'].includes(collection)) return null;
	try {
		const response = await fetch(`${connection.baseUrl}/api/control/${collection}/${taskId}/media/${index}/file`, {
			headers: { Authorization: `Bearer ${connection.token}` },
			redirect: 'error',
			signal: AbortSignal.timeout(30000),
		});
		if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'video/mp4') return null;
		if (Number(response.headers.get('content-length')) > 20 * 1024 * 1024) return null;
		const data = Buffer.from(await response.arrayBuffer());
		if (data.length > 20 * 1024 * 1024) return null;
		return `data:video/mp4;base64,${data.toString('base64')}`;
	} catch { return null; }
});

ipcMain.handle('control:profile', async (event) => {
	if (!connection) throw new Error('Сначала подключитесь к серверу.');
	const profile = await request(connection.baseUrl, connection.token, 'POST', '/profile', undefined, 20000);
	const parent = BrowserWindow.fromWebContents(event.sender);
	const { canceled, filePath } = await dialog.showSaveDialog(parent, {
		defaultPath: `bot-${Date.now()}.cpuprofile`,
		filters: [{ name: 'CPU profile', extensions: ['cpuprofile'] }],
	});
	if (canceled || !filePath) return { saved: false };
	await fs.writeFile(filePath, JSON.stringify(profile));
	return { saved: true, filePath };
});

ipcMain.handle('control:call', async (_event, action, value) => {
	if (!connection) throw new Error('Сначала подключитесь к серверу.');
	const { baseUrl, token } = connection;
	switch (action) {
		case 'status': return request(baseUrl, token, 'GET', '/status');
		case 'metrics': return request(baseUrl, token, 'GET', '/metrics');
		case 'database': return request(baseUrl, token, 'GET', '/database');
		case 'queue': return request(baseUrl, token, 'GET', '/queue');
		case 'scheduled': return request(baseUrl, token, 'GET', '/scheduled');
		case 'logs': {
			const after = Number(value);
			if (!Number.isSafeInteger(after) || after < 0) throw new Error('Неверный номер записи.');
			return request(baseUrl, token, 'GET', `/logs?after=${after}`);
		}
		case 'pause':
			if (typeof value !== 'boolean') throw new Error('Неверное значение паузы.');
			return request(baseUrl, token, 'POST', '/pause', { paused: value });
		case 'sendNext': return request(baseUrl, token, 'POST', '/send-next');
		case 'deleteTask':
			if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) {
				throw new Error('Неверный ID записи.');
			}
			return request(baseUrl, token, 'DELETE', `/queue/${value}`);
		default: throw new Error('Неизвестная команда.');
	}
});

function createWindow() {
	const window = new BrowserWindow({
		icon: path.join(__dirname, 'icon.ico'),
		width: 1280,
		height: 850,
		minWidth: 850,
		minHeight: 650,
		webPreferences: {
			preload: path.join(__dirname, 'preload.js'),
			contextIsolation: true,
			sandbox: true,
			nodeIntegration: false,
		},
	});
	window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
	window.webContents.on('will-navigate', (event) => event.preventDefault());
	window.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
	sessionStore = createSessionStore(path.join(app.getPath('appData'), 'Autopost Control'), safeStorage);
	createWindow();
	app.on('activate', () => {
		if (BrowserWindow.getAllWindows().length === 0) createWindow();
	});
});

app.on('window-all-closed', () => {
	if (process.platform !== 'darwin') app.quit();
});
