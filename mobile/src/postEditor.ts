import { File as DeviceFile } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { Platform } from 'react-native';
import type { Credentials, QueueTask } from './api';

export type DraftItem = { index?: number; uploadId?: string; type: string; text: string; fileName?: string | null; unavailableReason?: string };
export const draftItems = (task: Pick<QueueTask, 'items'>): DraftItem[] => task.items.map((item, index) => ({ ...item, index }));
export function moveItem(items: DraftItem[], index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= items.length) return items;
  const result = [...items];
  [result[index], result[target]] = [result[target], result[index]];
  return result;
}
export function localDate(value: string) {
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function futureDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(value)) throw new Error('Формат времени: ГГГГ-ММ-ДД ЧЧ:ММ.');
  const date = new Date(value.replace(' ', 'T'));
  if (!Number.isFinite(date.getTime()) || localDate(date.toISOString()) !== value || date <= new Date()) throw new Error('Укажите корректное будущее время.');
  return date.toISOString();
}
export async function uploadFiles(credentials: Credentials, onFile: (item: DraftItem) => void, remaining: number) {
  let files: (Blob & { name: string; size: number })[];
  if (Platform.OS === 'web') {
    files = await new Promise((resolve) => {
      const input = document.createElement('input'); input.type = 'file'; input.multiple = true;
      input.onchange = () => resolve(Array.from(input.files || [])); input.oncancel = () => resolve([]); input.click();
    });
  } else {
    const selected = await DeviceFile.pickFileAsync({ multipleFiles: true });
    files = selected.canceled ? [] : selected.result;
  }
  if (files.length > remaining) throw new Error('В одном посте может быть до 10 файлов.');
  for (const file of files) {
    if (file.size > 20 * 1024 * 1024) throw new Error('Файл превышает 20 МБ.');
    const response = await fetch(`${credentials.baseUrl}/api/control/uploads?name=${encodeURIComponent(file.name)}`, {
      method: 'POST', headers: { Authorization: `Bearer ${credentials.token}`, 'Content-Type': 'application/octet-stream' }, body: file, redirect: 'error',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Не удалось добавить файл.');
    onFile({ ...data, text: '' });
  }
}
