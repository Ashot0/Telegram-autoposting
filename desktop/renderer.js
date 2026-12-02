const $ = (id) => document.getElementById(id);
const pageNames = { overview: 'Обзор', queue: 'Очередь', scheduled: 'Отложенные', database: 'База данных', logs: 'Логи', performance: 'Производительность', settings: 'Подключение' };
const logLabels = { log: 'Событие', info: 'Информация', warn: 'Предупреждение', error: 'Ошибка' };
const mediaLabels = { photo: 'Фото', video: 'Видео', document: 'Документ', audio: 'Аудио', animation: 'GIF', sticker: 'Стикер', voice: 'Голосовое', video_note: 'Видеосообщение', text: 'Текст', media: 'Медиа' };
const state = { connected: false, paused: false, refreshing: false, busy: false, logCursor: 0, logs: [], queue: [], scheduled: [], scheduledTotal: 0, database: null, status: null, page: 'overview' };
let noticeTimer;
let videoRequest = 0;
const previewCache = new Map();
const previewObserver = new IntersectionObserver((entries) => {
	for (const entry of entries) {
		if (!entry.isIntersecting) continue;
		previewObserver.unobserve(entry.target);
		const image = entry.target.querySelector('img');
		const key = `${image.dataset.collection}:${image.dataset.task}:${image.dataset.index}:${image.dataset.version}`;
		let pending = previewCache.get(key);
		if (!pending) {
			pending = window.botControl.preview(image.dataset.task, Number(image.dataset.index), image.dataset.collection)
				.then((source) => { if (!source) previewCache.delete(key); return source; })
				.catch(() => { previewCache.delete(key); return null; });
			previewCache.set(key, pending);
			if (previewCache.size > 100) previewCache.delete(previewCache.keys().next().value);
		}
		pending.then((source) => { if (source && image.isConnected) image.src = source; }).catch(() => {});
	}
}, { rootMargin: '120px' });

function showNotice(message, error = false) {
	clearTimeout(noticeTimer);
	$('notice').textContent = message;
	$('notice').classList.toggle('error', error);
	$('notice').hidden = false;
	noticeTimer = setTimeout(() => { $('notice').hidden = true; }, error ? 9000 : 6000);
}

function date(value, short = false) {
	if (!value) return '—';
	const parsed = new Date(value);
	if (Number.isNaN(parsed.getTime())) return '—';
	return parsed.toLocaleString('ru-RU', short ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' } : undefined);
}

function bytes(value) {
	return typeof value === 'number' ? `${(value / 1024 / 1024).toFixed(1)} МБ` : '—';
}

function empty(container, title, description) {
	const box = document.createElement('div');
	box.className = 'empty-state';
	const strong = document.createElement('strong');
	strong.textContent = title;
	box.append(strong, document.createTextNode(description));
	container.replaceChildren(box);
}

function itemRow(icon, title, detail, meta, action) {
	const row = document.createElement('div');
	row.className = 'item-row';
	const marker = document.createElement('div');
	marker.className = 'item-icon';
	marker.textContent = icon;
	const content = document.createElement('div');
	content.className = 'item-body';
	const heading = document.createElement('strong');
	heading.textContent = title;
	const sub = document.createElement('small');
	sub.textContent = detail;
	content.append(heading, sub);
	const time = document.createElement('span');
	time.className = 'item-meta';
	time.textContent = meta;
	row.append(marker, content, time);
	if (action) {
		const button = document.createElement('button');
		button.className = 'row-action';
		button.type = 'button';
		button.textContent = 'Удалить';
		button.setAttribute('aria-label', `Удалить ${title}`);
		button.addEventListener('click', action);
		row.append(button);
	}
	return row;
}

async function openVideo(taskId, index, title, collection = 'queue', isPhoto = false) {
	closeVideo();
	const requestId = ++videoRequest;
	$('video-title').textContent = title;
	$('video-message').textContent = isPhoto ? 'Загружаем фото…' : 'Загружаем видео…';
	$('video-message').hidden = false;
	$('video-player').hidden = true;
	$('video-dialog').hidden = false;
	$('video-close').focus();
	try {
		const source = await window.botControl[isPhoto ? 'image' : 'video'](taskId, index, collection);
		if (requestId !== videoRequest) return;
		if (!source) throw new Error('Медиа недоступно или превышает 20 МБ.');
		const viewer = $(isPhoto ? 'image-viewer' : 'video-player');
		viewer.src = source;
		viewer.hidden = false;
		$('video-message').hidden = true;
	} catch (error) {
		if (requestId === videoRequest) $('video-message').textContent = error.message;
	}
}

function closeVideo() {
	videoRequest++;
	const player = $('video-player');
	player.pause();
	player.removeAttribute('src');
	player.load();
	player.hidden = true;
	$('image-viewer').removeAttribute('src');
	$('image-viewer').hidden = true;
	$('video-dialog').hidden = true;
}

function queueRow(task, allowDelete, collection = 'queue') {
	const items = task.items || [];
	const type = items.map((item) => mediaLabels[item.type] || item.type).filter(Boolean).join(', ') || 'Сообщение';
	const preview = items.map((item) => item.text || item.fileName).filter(Boolean).join(' · ');
	const detail = preview || `${items.length} элементов · ${task.status === 'processing' ? 'обрабатывается' : 'ожидает'}`;
	const scheduled = collection === 'scheduled';
	const scheduledDate = scheduled ? new Date(task.sendDate).toLocaleString('ru-RU', { timeZone: 'Europe/Kiev' }) : '';
	const row = itemRow(scheduled ? '◷' : items.length > 1 ? '▦' : '↗', type,
		scheduled ? `Отправка: ${scheduledDate} (Киев) · ${task.status === 'failed' ? 'Ошибка отправки' : 'Ожидает'}` : detail,
		scheduled ? '' : date(task.createdAt, true),
		null);
	if (scheduled && preview) {
		const text = document.createElement('p');
		text.className = 'scheduled-content';
		text.textContent = preview;
		row.querySelector('.item-body').append(text);
	}
	const media = items.filter((item) => item.type !== 'text');
	if (media.length) {
		const strip = document.createElement('div');
		strip.className = 'queue-media-strip';
		items.forEach((item, index) => {
			if (item.type === 'text') return;
			const playable = ['video', 'video_note', 'animation'].includes(item.type);
			const openable = !item.unavailableReason && (playable || item.type === 'photo');
			const tile = document.createElement(openable ? 'button' : 'div');
			tile.className = 'queue-media-tile';
			tile.title = item.fileName || mediaLabels[item.type] || item.type;
			if (openable) {
				tile.type = 'button';
				tile.classList.add('playable');
				tile.setAttribute('aria-label', `Открыть ${tile.title}`);
				tile.addEventListener('click', () => openVideo(task.id, index, tile.title, collection, !playable));
			}
			const fallback = document.createElement('span');
			fallback.className = 'queue-media-fallback';
			fallback.textContent = ({ photo: '▧', video: '▻', animation: '▻', video_note: '▻', audio: '♫', voice: '♫', document: '▤', sticker: '✦' })[item.type] || '•';
			tile.append(fallback);
			if (item.preview) {
				const image = document.createElement('img');
				image.alt = `Превью: ${item.fileName || mediaLabels[item.type] || item.type}`;
				image.hidden = true;
				image.dataset.task = task.id;
				image.dataset.collection = collection;
				image.dataset.index = String(index);
				image.dataset.version = item.previewVersion || '';
				image.addEventListener('load', () => { image.hidden = false; fallback.hidden = true; });
				tile.append(image);
				previewObserver.observe(tile);
			}
			if (playable) {
				const play = document.createElement('span');
				play.className = 'queue-media-play';
				play.textContent = '▶';
				tile.append(play);
			}
			const label = document.createElement('span');
			label.className = 'queue-media-label';
			label.textContent = item.fileName || mediaLabels[item.type] || item.type;
			tile.append(label);
			strip.append(tile);
		});
		row.querySelector('.item-body').append(strip);
	}
	const unavailable = items.find((item) => item.unavailableReason);
	if (unavailable) {
		const warning = document.createElement('p'); warning.className = 'editor-error';
		warning.textContent = unavailable.unavailableReason; row.querySelector('.item-body').append(warning);
	}
	if ((allowDelete || scheduled) && task.status !== 'processing') {
		const actions = document.createElement('div'); actions.className = 'post-actions';
		const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'button outline'; edit.textContent = 'Редактировать';
		edit.addEventListener('click', () => window.postEditor.open(task, collection, refresh));
		const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button outline'; remove.textContent = 'Удалить';
		remove.addEventListener('click', () => deleteTask(task.id, collection));
		actions.append(edit, remove); row.querySelector('.item-body').append(actions);
	}
	return row;
}

function renderQueue() {
	previewObserver.disconnect();
	const search = $('queue-search').value.trim().toLowerCase();
	const filter = $('queue-filter').value;
	const tasks = state.queue.filter((task) =>
		(filter === 'all' || task.status === filter) &&
		(!search || `${task.status} ${(task.items || []).map((item) => `${item.type} ${mediaLabels[item.type] || ''} ${item.text} ${item.fileName || ''}`).join(' ')}`.toLowerCase().includes(search)));
	const list = $('queue-list');
	if (!tasks.length) empty(list, search || filter !== 'all' ? 'Ничего не найдено' : 'Очередь пуста', search || filter !== 'all' ? 'Попробуйте другой запрос или фильтр.' : 'Новые сообщения появятся здесь.');
	else list.replaceChildren(...tasks.map((task) => queueRow(task, true)));
	const overview = $('overview-queue-list');
	if (!state.queue.length) empty(overview, 'Очередь пуста', 'Посты появятся после отправки боту.');
	else overview.replaceChildren(...state.queue.slice(0, 4).map((task) => queueRow(task, false)));
	$('queue-total').textContent = `${tasks.length} из ${state.status?.queueCount ?? state.queue.length}`;
}

function renderScheduled() {
	const search = $('scheduled-search').value.trim().toLowerCase();
	const filter = $('scheduled-filter').value;
	const tasks = state.scheduled.filter((task) => (filter === 'all' || task.status === filter) &&
		(!search || task.items.map((item) => `${mediaLabels[item.type] || item.type} ${item.text} ${item.fileName || ''}`).join(' ').toLowerCase().includes(search)));
	const posts = $('scheduled-queue-list');
	if (!tasks.length) empty(posts, 'Нет отложенных постов', search || filter !== 'all' ? 'Попробуйте другой поиск или фильтр.' : 'Отправьте боту сообщение с датой в тексте или подписи.');
	else posts.replaceChildren(...tasks.map((task) => queueRow(task, false, 'scheduled')));
	$('scheduled-total').textContent = `${tasks.length} из ${state.scheduledTotal}`;
	$('nav-scheduled-count').textContent = state.scheduledTotal;
	for (const tile of document.querySelectorAll('.queue-media-tile')) {
		if (tile.querySelector('img:not([src])')) previewObserver.observe(tile);
	}
}

function renderScheduledSummary() {
	const list = $('scheduled-list');
	const items = state.database?.recentScheduled || [];
	if (!items.length) return empty(list, 'Нет отложенных сообщений', 'Запланированные публикации появятся здесь.');
	list.replaceChildren(...items.map((item) => itemRow('◷', `Отправка ${date(item.sendDate)}`, `Статус: ${{ pending: 'Ожидает', failed: 'С ошибкой', sent: 'Отправлено' }[item.status] || 'Ожидает'} · создано ${date(item.createdAt)}`, '')));
}

function renderLogs() {
	const search = $('log-search').value.trim().toLowerCase();
	const level = $('log-filter').value;
	const entries = state.logs.filter((entry) => (level === 'all' || entry.level === level) && (!search || entry.message.toLowerCase().includes(search)));
	const list = $('logs');
	if (!entries.length) empty(list, 'Записей нет', search || level !== 'all' ? 'Сбросьте поиск или фильтр.' : 'Новые события появятся автоматически.');
	else list.replaceChildren(...entries.map((entry) => {
		const row = document.createElement('div');
		row.className = `log-row ${entry.level}`;
		const time = document.createElement('time');
		time.textContent = new Date(entry.at).toLocaleTimeString('ru-RU');
		const badge = document.createElement('span');
		badge.className = 'log-level';
		badge.textContent = logLabels[entry.level] || entry.level;
		const message = document.createElement('p');
		message.textContent = entry.message;
		row.append(time, badge, message);
		return row;
	}));
	if ($('log-autoscroll').checked) list.scrollTop = list.scrollHeight;
	$('log-total').textContent = `${entries.length} записей`;
	const recent = $('overview-log-list');
	const latest = state.logs.slice(-4).reverse();
	if (!latest.length) empty(recent, 'Пока нет событий', 'Логи текущего запуска появятся здесь.');
	else recent.replaceChildren(...latest.map((entry) => itemRow(entry.level === 'error' ? '!' : '≡', entry.message, logLabels[entry.level] || entry.level, new Date(entry.at).toLocaleTimeString('ru-RU'))));
}

function renderStatus() {
	const status = state.status;
	if (!status) return;
	$('sidebar-connection').textContent = 'Сервер подключён';
	state.paused = status.paused;
	const running = status.botReady;
	$('hero-title').textContent = running ? (status.paused ? 'Публикации на паузе' : 'Бот работает стабильно') : 'Бот запускается';
	$('hero-subtitle').textContent = running ? (status.paused ? 'Автоматическая отправка остановлена. Сообщения остаются в очереди.' : 'Автоматическая отправка активна. Все события под контролем.') : 'Сервер доступен, ожидаем запуска Telegram-бота.';
	for (const id of ['hero-dot', 'sidebar-dot']) {
		$(id).className = `signal ${running && !status.paused ? 'ok' : 'warn'}`;
	}
	$('pause-button').textContent = status.paused ? '▶ Возобновить' : 'Ⅱ Поставить на паузу';
	$('send-button').disabled = state.busy || !running || status.paused || !status.queueCount;
	$('overview-queue').textContent = status.queueCount ?? '—';
	$('nav-queue-count').textContent = status.queueCount ?? '—';
	$('overview-next').textContent = date(status.nextRun, true);
	$('overview-db').textContent = status.databaseConnected ? 'На связи' : 'Недоступна';
	const dbPill = $('db-status-pill');
	dbPill.textContent = status.databaseConnected ? '● Подключена' : '● Недоступна';
	dbPill.className = `connection-pill ${status.databaseConnected ? 'ok' : 'warn'}`;
	$('connection-pill').textContent = running ? (status.paused ? '● Пауза' : '● Работает') : '● Запускается';
	$('connection-pill').className = `connection-pill ${running && !status.paused ? 'ok' : 'warn'}`;
}

function renderDatabase() {
	if (!state.database) return;
	$('db-pending').textContent = state.database.pending;
	$('db-processing').textContent = state.database.processing;
	$('db-scheduled').textContent = state.database.scheduled;
	$('db-failed').textContent = state.database.failed;
	$('overview-scheduled').textContent = state.database.scheduled;
	renderScheduledSummary();
}

function renderMetrics(metrics) {
	$('cpu').textContent = `${metrics.cpuPercent}%`;
	$('rss').textContent = bytes(metrics.rssBytes);
	$('heap').textContent = `${bytes(metrics.heapUsedBytes)} / ${bytes(metrics.heapTotalBytes)}`;
	$('loop').textContent = `${metrics.eventLoopP95Ms} мс`;
	const hours = Math.floor(metrics.uptimeSeconds / 3600);
	const minutes = Math.floor((metrics.uptimeSeconds % 3600) / 60);
	$('uptime').textContent = `${hours} ч ${minutes} мин`;
}

function showPage(page) {
	if (!pageNames[page]) return;
	state.page = page;
	$('page-crumb').textContent = state.connected ? pageNames[page] : 'Подключение';
	for (const item of document.querySelectorAll('[data-page]')) {
		item.classList.toggle('active', item.dataset.page === page);
	}
	for (const view of document.querySelectorAll('[data-view]')) {
		view.classList.toggle('active', view.dataset.view === page);
		view.hidden = view.dataset.view !== page;
	}
}

function setConnected(connected, address = '') {
	state.connected = connected;
	$('connect-gate').hidden = connected;
	$('connected-content').hidden = !connected;
	$('sidebar-connection').textContent = connected ? 'Проверка связи' : 'Нет подключения';
	$('sidebar-address').textContent = connected ? address : 'Укажите сервер в настройках';
	$('settings-server').textContent = address;
	$('connection-pill').textContent = connected ? '● Проверка связи' : 'Не подключено';
	$('connection-pill').className = `connection-pill ${connected ? 'ok' : ''}`;
	$('sidebar-dot').className = `signal ${connected ? 'warn' : ''}`;
	if (connected) showPage('overview');
	else { $('page-crumb').textContent = 'Подключение'; state.page = 'overview'; }
}

async function refresh() {
	if (!state.connected || state.refreshing) return;
	state.refreshing = true;
	try {
		const results = await Promise.allSettled([
			window.botControl.call('status'), window.botControl.call('metrics'),
			window.botControl.call('database'), window.botControl.call('queue'),
			window.botControl.call('logs', state.logCursor),
			window.botControl.call('scheduled'),
		]);
		const [status, metrics, database, queue, logs, scheduled] = results.map((item) => item.status === 'fulfilled' ? item.value : null);
		if (status) { state.status = status; renderStatus(); }
		else {
			$('sidebar-connection').textContent = 'Нет связи с сервером';
			$('sidebar-dot').className = 'signal warn';
			$('connection-pill').textContent = '● Нет связи';
			$('connection-pill').className = 'connection-pill warn';
		}
		if (metrics) renderMetrics(metrics);
		if (database) { state.database = database; renderDatabase(); }
		if (queue) { state.queue = queue.tasks; renderQueue(); }
		if (scheduled) { state.scheduled = scheduled.tasks; state.scheduledTotal = scheduled.total; }
		renderScheduled();
		if (logs) {
			for (const entry of logs.entries) state.logCursor = Math.max(state.logCursor, entry.id);
			state.logs = [...state.logs, ...logs.entries].slice(-300);
			renderLogs();
		}
		$('last-updated').textContent = `Обновлено ${new Date().toLocaleTimeString('ru-RU')}`;
		$('overview-date').textContent = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
		const failed = results.find((result) => result.status === 'rejected');
		if (failed) showNotice(`Часть данных недоступна: ${failed.reason.message}`, true);
	} catch (error) { showNotice(error.message, true); }
	finally { state.refreshing = false; }
}

function confirmAction(title, description, buttonLabel) {
	return new Promise((resolve) => {
		const previousFocus = document.activeElement;
		$('dialog-title').textContent = title;
		$('dialog-description').textContent = description;
		$('dialog-confirm').textContent = buttonLabel;
		$('confirm-dialog').hidden = false;
		$('dialog-cancel').focus();
		const close = (accepted) => {
			$('confirm-dialog').hidden = true;
			$('dialog-cancel').removeEventListener('click', cancel);
			$('dialog-confirm').removeEventListener('click', accept);
			$('confirm-dialog').removeEventListener('click', backdrop);
			document.removeEventListener('keydown', keydown);
			previousFocus?.focus();
			resolve(accepted);
		};
		const cancel = () => close(false);
		const accept = () => close(true);
		const backdrop = (event) => { if (event.target === $('confirm-dialog')) close(false); };
		const keydown = (event) => {
			if (event.key === 'Escape') close(false);
			if (event.key === 'Tab') {
				event.preventDefault();
				const current = document.activeElement;
				const next = current === $('dialog-cancel') ? $('dialog-confirm') : $('dialog-cancel');
				next.focus();
			}
		};
		$('dialog-cancel').addEventListener('click', cancel);
		$('dialog-confirm').addEventListener('click', accept);
		$('confirm-dialog').addEventListener('click', backdrop);
		document.addEventListener('keydown', keydown);
	});
}

async function deleteTask(id, collection = 'queue') {
	if (state.busy || !await confirmAction('Удалить пост?', 'Пост не будет опубликован.', 'Удалить')) return;
	state.busy = true;
	try { await window.botControl.deletePost(collection, id); await refresh(); showNotice('Пост удалён.'); }
	catch (error) { showNotice(error.message, true); }
	finally { state.busy = false; renderStatus(); }
}

document.addEventListener('click', (event) => {
	const button = event.target.closest('[data-page]');
	if (button) showPage(button.dataset.page);
});

$('connect-form').addEventListener('submit', async (event) => {
	event.preventDefault();
	const button = $('connect-button');
	button.disabled = true;
	try {
		const address = $('address').value.trim();
		const status = await window.botControl.connect(address, $('token').value);
		$('token').value = '';
		state.status = status;
		state.logs = [];
		state.logCursor = 0;
		previewCache.clear();
		setConnected(true, new URL(address).host);
		renderStatus();
		await refresh();
		showNotice('Подключение установлено.');
	} catch (error) { showNotice(error.message, true); }
	finally { button.disabled = false; }
});

$('disconnect-button').addEventListener('click', async () => {
	try {
		await window.botControl.disconnect();
		state.status = null;
		state.database = null;
		state.queue = [];
		state.scheduled = [];
		state.scheduledTotal = 0;
		state.logs = [];
		state.logCursor = 0;
		previewCache.clear();
		setConnected(false);
		showNotice('Сервер отключён. Сохранённый токен удалён.');
	} catch (error) { showNotice(error.message, true); }
});

$('pause-button').addEventListener('click', async () => {
	if (state.busy) return;
	state.busy = true;
	$('pause-button').disabled = true;
	try {
		const result = await window.botControl.call('pause', !state.paused);
		state.paused = result.paused;
		if (state.status) state.status.paused = result.paused;
		renderStatus();
		await refresh();
		showNotice(result.paused ? 'Автоматическая отправка приостановлена.' : 'Автоматическая отправка возобновлена.');
	}
	catch (error) { showNotice(error.message, true); }
	finally { state.busy = false; $('pause-button').disabled = false; }
});

$('send-button').addEventListener('click', async () => {
	if (state.busy || !await confirmAction('Отправить следующий пост?', 'Первый ожидающий пост будет сразу опубликован в канале.', 'Отправить')) return;
	state.busy = true;
	$('send-button').disabled = true;
	try {
		const result = await window.botControl.call('sendNext');
		await refresh();
		showNotice({ sent: 'Пост отправлен.', empty: 'Очередь пуста.', paused: 'Сначала снимите паузу.' }[result.status] || 'Команда выполнена.');
	} catch (error) { showNotice(error.message, true); }
	finally { state.busy = false; renderStatus(); }
});

$('profile-button').addEventListener('click', async () => {
	const button = $('profile-button');
	button.disabled = true;
	button.textContent = 'Идёт запись…';
	try {
		const result = await window.botControl.profile();
		$('profile-result').textContent = result.saved ? `Сохранено: ${result.filePath}` : 'Сохранение отменено';
		showNotice(result.saved ? 'CPU-профиль записан.' : 'Сохранение отменено.');
	} catch (error) { showNotice(error.message, true); }
	finally { button.disabled = false; button.textContent = 'Записать профиль'; }
});

$('queue-search').addEventListener('input', renderQueue);
$('queue-filter').addEventListener('change', renderQueue);
$('scheduled-search').addEventListener('input', renderScheduled);
$('scheduled-filter').addEventListener('change', renderScheduled);
$('log-search').addEventListener('input', renderLogs);
$('log-filter').addEventListener('change', renderLogs);
$('refresh-button').addEventListener('click', refresh);
$('video-close').addEventListener('click', closeVideo);
$('image-viewer').addEventListener('error', () => {
	$('image-viewer').hidden = true;
	$('video-message').hidden = false;
	$('video-message').textContent = 'Не удалось отобразить фото.';
});
$('video-dialog').addEventListener('click', (event) => { if (event.target === $('video-dialog')) closeVideo(); });
document.addEventListener('keydown', (event) => {
	if (event.key === 'Escape' && !$('video-dialog').hidden) closeVideo();
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r') { event.preventDefault(); refresh(); }
});
setInterval(refresh, 5000);
(async () => {
	try {
		const saved = await window.botControl.restore();
		if (saved) {
			$('address').value = saved.baseUrl;
			setConnected(true, new URL(saved.baseUrl).host);
			await refresh();
			return;
		}
	} catch (error) { showNotice(error.message, true); }
	setConnected(false);
})();
