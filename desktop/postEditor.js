(() => {
	const get = (id) => document.getElementById(id);
	let editor = null;
	let busy = false;
	function close() { if (!busy) { editor = null; get('post-editor').hidden = true; } }
	function setBusy(value) {
		busy = value;
		for (const control of get('post-editor-form').querySelectorAll('button,input,textarea')) control.disabled = value;
		if (!value) renderItems();
	}
	function button(text, label, action, disabled = false) {
		const node = document.createElement('button'); node.type = 'button'; node.textContent = text;
		node.className = 'button outline'; node.setAttribute('aria-label', label); node.disabled = disabled;
		node.addEventListener('click', action); return node;
	}
	function renderItems() {
		if (!editor) return;
		get('post-editor-items').replaceChildren(...editor.items.map((item, index) => {
			const row = document.createElement('section'); row.className = 'editor-item';
			const heading = document.createElement('strong'); heading.textContent = `${index + 1}. ${item.fileName || ({ photo: 'Фото', video: 'Видео', text: 'Текст', audio: 'Аудио', document: 'Документ' })[item.type] || item.type}`;
			const caption = document.createElement('textarea'); caption.value = item.text;
			caption.setAttribute('aria-label', `Подпись ${index + 1}`); caption.disabled = ['sticker', 'video_note'].includes(item.type);
			caption.addEventListener('input', () => { item.text = caption.value; });
			const actions = document.createElement('div'); actions.className = 'editor-item-actions';
			const move = (delta) => { const target = index + delta; [editor.items[index], editor.items[target]] = [editor.items[target], editor.items[index]]; renderItems(); };
			actions.append(button('↑', `Переместить файл ${index + 1} вверх`, () => move(-1), index === 0),
				button('↓', `Переместить файл ${index + 1} вниз`, () => move(1), index === editor.items.length - 1),
				button('Удалить', `Удалить файл ${index + 1}`, () => { editor.items.splice(index, 1); renderItems(); }));
			row.append(heading, caption, actions);
			if (item.unavailableReason) { const warning = document.createElement('p'); warning.textContent = item.unavailableReason; row.append(warning); }
			return row;
		}));
		get('post-editor-add').disabled = busy || editor.items.length >= 10;
		get('post-editor-save').disabled = busy || !editor.items.length;
		get('post-editor-text').hidden = Boolean(editor.items.length);
	}
	window.postEditor = {
		open(task, collection, onSave) {
			if (busy) return;
			editor = { id: task.id, collection, editVersion: task.editVersion || 0, onSave,
				items: task.items.map((item, index) => ({ ...item, index })), date: '' };
			if (task.sendDate) {
				const date = new Date(task.sendDate); date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
				editor.date = date.toISOString().slice(0, 16);
			}
			get('post-editor-date').value = editor.date;
			get('post-editor-date-label').hidden = collection !== 'scheduled';
			get('post-editor-error').textContent = ''; get('post-editor').hidden = false;
			renderItems(); get('post-editor-close').focus();
		}, close,
	};
	get('post-editor-close').addEventListener('click', close);
	get('post-editor-text').addEventListener('click', () => { editor.items.push({ type: 'text', text: '' }); renderItems(); });
	get('post-editor-add').addEventListener('click', async () => {
		if (!editor || busy) return;
		setBusy(true); get('post-editor-error').textContent = '';
		try {
			const files = await window.botControl.uploadFiles(10 - editor.items.length);
			for (const file of files) {
				if (editor.items.length === 1 && editor.items[0].type === 'text') editor.items = [{ ...file, text: editor.items[0].text }];
				else editor.items.push({ ...file, text: '' });
			}
		} catch (error) { get('post-editor-error').textContent = error.message; }
		finally { setBusy(false); }
	});
	get('post-editor-form').addEventListener('submit', async (event) => {
		event.preventDefault(); if (!editor || busy) return;
		setBusy(true); get('post-editor-error').textContent = '';
		try {
			const changes = { editVersion: editor.editVersion,
				items: editor.items.map(({ index, uploadId, type, text }) => ({ index, uploadId, type, text })) };
			if (editor.collection === 'scheduled' && get('post-editor-date').value !== editor.date) {
				const date = new Date(get('post-editor-date').value);
				if (!Number.isFinite(date.getTime()) || date <= new Date()) throw new Error('Укажите корректное будущее время.');
				changes.sendDate = date.toISOString();
			}
			await window.botControl.updatePost(editor.collection, editor.id, changes);
			await editor.onSave(); busy = false; close();
		} catch (error) { get('post-editor-error').textContent = error.message; }
		finally { setBusy(false); }
	});
	document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
})();
