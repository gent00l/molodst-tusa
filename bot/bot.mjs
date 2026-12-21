// Telegram bot that edits the site's content.json (events, "О нас", merch texts, links).
// No dependencies: Node 18+, long polling. Env: BOT_TOKEN, ADMIN_IDS (comma-separated Telegram user ids),
// BOT_PASSWORD (sending it grants admin), DATA_DIR (where content.json and uploads/ live, served by Caddy), SEED (content.json to start from), SITE_URL.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import * as C from './content.mjs';

const { BOT_TOKEN, BOT_PASSWORD = '', ADMIN_IDS = '', DATA_DIR = '/var/lib/molodost-bot', SEED, SITE_URL = 'https://molodostusa.eu' } = process.env;
if (!BOT_TOKEN) throw new Error('BOT_TOKEN is not set');
const FILE = join(DATA_DIR, 'content.json');
// Password grants are tied to the password's hash, so changing BOT_PASSWORD revokes them all.
const ADMINS_FILE = join(DATA_DIR, 'admins.json');
const PASS_TAG = createHmac('sha256', BOT_TOKEN).update(BOT_PASSWORD).digest('hex').slice(0, 16);
const grants = Object.fromEntries(Object.entries(existsSync(ADMINS_FILE) ? JSON.parse(readFileSync(ADMINS_FILE, 'utf8')) : {})
  .filter(([, tag]) => BOT_PASSWORD && tag === PASS_TAG));
const ADMINS = new Set([...ADMIN_IDS.split(',').map(s => s.trim()).filter(Boolean), ...Object.keys(grants)]);
const UPLOADS = join(DATA_DIR, 'uploads');
const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

mkdirSync(UPLOADS, { recursive: true });
if (!existsSync(FILE)) copyFileSync(SEED ?? new URL('../content.json', import.meta.url), FILE);

const load = () => JSON.parse(readFileSync(FILE, 'utf8'));
function save(c) {
  writeFileSync(FILE + '.tmp', JSON.stringify(c, null, 2));
  renameSync(FILE + '.tmp', FILE); // atomic: the site never reads a half-written file
}

async function tg(method, body) {
  const r = await fetch(`${API}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!j.ok) throw new Error(`${method}: ${j.description}`);
  return j.result;
}

const btn = (text, data) => ({ text, callback_data: data });
const send = (chat, text, rows) => tg('sendMessage', { chat_id: chat, text, reply_markup: rows && { inline_keyboard: rows } });

// shortcut: pending input lives in memory, a bot restart forgets a half-finished edit — fine for a couple of admins.
const pending = new Map();

const mainMenu = chat => send(chat, 'Что меняем на molodostusa.eu?', [
  [btn('📅 События', 'evs')],
  [btn('✏️ Тексты (о нас, мерч…)', 'txs')],
  [btn('🔗 Ссылки', 'lns')],
  [{ text: '🌐 Открыть сайт', url: SITE_URL }],
]);

function eventsMenu(chat) {
  const c = load();
  return send(chat, c.events.length ? 'События (в порядке на сайте):' : 'Событий нет.', [
    ...c.events.map(e => [btn(`${e.city} · ${C.STATUSES[e.status] ?? e.status}`, `ev:${e.id}`)]),
    [btn('➕ Добавить событие', 'add')],
    [btn('« Меню', 'menu')],
  ]);
}

function eventMenu(chat, id) {
  const ev = load().events.find(e => e.id === id);
  if (!ev) return eventsMenu(chat);
  const fields = Object.entries(C.EVENT_FIELDS).map(([k, label]) => btn(label, `evf:${id}:${k}`));
  const rows = [];
  for (let i = 0; i < fields.length; i += 2) rows.push(fields.slice(i, i + 2));
  return send(chat, C.describeEvent(ev), [
    ...rows,
    [btn('🖼 Фото', `evp:${id}`), btn(`Статус: ${C.STATUSES[ev.status]} ↻`, `evs:${id}`)],
    [btn('⬆️ Выше', `evu:${id}`), btn('🗑 Удалить', `evd:${id}`)],
    [btn('« К событиям', 'evs')],
  ]);
}

const listMenu = (chat, title, labels, prefix) => send(chat, title, [
  ...Object.entries(labels).map(([k, label]) => [btn(label, `${prefix}:${k}`)]),
  [btn('« Меню', 'menu')],
]);

function edit(fn) {
  const c = load();
  const err = fn(c);
  if (!err) save(c);
  return err;
}

async function onCallback(chat, data) {
  const [cmd, id, field] = data.split(':');
  pending.delete(chat);
  const c = load();
  switch (cmd) {
    case 'menu': return mainMenu(chat);
    case 'evs': if (!id) return eventsMenu(chat); edit(x => C.cycleStatus(x, id)); return eventMenu(chat, id);
    case 'ev': return eventMenu(chat, id);
    case 'add': pending.set(chat, { type: 'add' }); return send(chat, 'Название города для нового события? (/cancel — отмена)');
    case 'evf': {
      const ev = c.events.find(e => e.id === id);
      pending.set(chat, { type: 'evf', id, field });
      const clear = field === 'city' ? '' : '\nОтправь «-», чтобы очистить.';
      return send(chat, `${C.EVENT_FIELDS[field]}\nСейчас: ${ev?.[field] || '—'}\n\nОтправь новое значение.${clear} /cancel — отмена`);
    }
    case 'evp': pending.set(chat, { type: 'photo', id }); return send(chat, 'Пришли фото (как фото, не файлом). «-» — убрать фото, будет цветная плитка. /cancel — отмена');
    case 'evu': edit(x => C.moveUp(x, id)); return eventMenu(chat, id);
    case 'evd': return send(chat, 'Точно удалить событие?', [[btn('Да, удалить', `evdy:${id}`), btn('Нет', `ev:${id}`)]]);
    case 'evdy': edit(x => C.removeEvent(x, id)); await send(chat, 'Удалено.'); return eventsMenu(chat);
    case 'txs': return listMenu(chat, 'Какой текст меняем?', C.TEXTS, 'tx');
    case 'tx':
      pending.set(chat, { type: 'tx', key: id });
      return send(chat, `${C.TEXTS[id]}\nСейчас:\n\n${c.texts[id] || '—'}\n\nОтправь новый текст.${id === 'about' ? ' Абзацы — через пустую строку.' : ''} /cancel — отмена`);
    case 'lns': return listMenu(chat, 'Какую ссылку меняем?', C.LINKS, 'ln');
    case 'ln':
      pending.set(chat, { type: 'ln', key: id });
      return send(chat, `${C.LINKS[id]}\nСейчас: ${c.links[id] || '—'}\n\nОтправь новую ссылку (https://…). /cancel — отмена`);
  }
}

async function savePhoto(id, photos) {
  const file = await tg('getFile', { file_id: photos.at(-1).file_id }); // last = largest size
  const r = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`);
  if (!r.ok) throw new Error(`photo download: ${r.status}`);
  // shortcut: replaced photos stay in uploads/, delete by hand if the disk ever fills.
  const name = `${id}-${Date.now()}.jpg`;
  writeFileSync(join(UPLOADS, name), Buffer.from(await r.arrayBuffer()));
  return `uploads/${name}`;
}

async function onMessage(chat, msg) {
  const text = msg.text ?? '';
  if (text === '/start' || text === '/menu') { pending.delete(chat); return mainMenu(chat); }
  if (text === '/cancel') { pending.delete(chat); return send(chat, 'Отменено.').then(() => mainMenu(chat)); }
  const p = pending.get(chat);
  if (!p) return mainMenu(chat);

  if (p.type === 'photo') {
    if (text.trim() === '-') edit(c => C.setPhoto(c, p.id, ''));
    else if (msg.photo) { const path = await savePhoto(p.id, msg.photo); edit(c => C.setPhoto(c, p.id, path)); }
    else return send(chat, 'Это не фото. Пришли фото или «-». /cancel — отмена');
    pending.delete(chat);
    await send(chat, 'Готово ✅ Уже на сайте.');
    return eventMenu(chat, p.id);
  }
  if (!text) return send(chat, 'Нужен текст. /cancel — отмена');

  if (p.type === 'add') {
    const c = load();
    const r = C.addEvent(c, text);
    if (r.error) return send(chat, r.error);
    save(c);
    pending.delete(chat);
    await send(chat, 'Добавлено со статусом «Скоро». Заполни дату, место и ссылку на билеты:');
    return eventMenu(chat, r.id);
  }
  const err = edit(c => p.type === 'evf' ? C.setEventField(c, p.id, p.field, text)
    : p.type === 'tx' ? C.setText(c, p.key, text) : C.setLink(c, p.key, text));
  if (err) return send(chat, `${err}. Попробуй ещё раз или /cancel`);
  pending.delete(chat);
  await send(chat, 'Готово ✅ Уже на сайте.');
  return p.type === 'evf' ? eventMenu(chat, p.id) : mainMenu(chat);
}

async function handle(u) {
  const msg = u.message ?? u.callback_query?.message;
  const from = u.message?.from ?? u.callback_query?.from;
  if (!msg || !from || msg.chat.type !== 'private') return;
  const chat = msg.chat.id;
  if (u.callback_query) await tg('answerCallbackQuery', { callback_query_id: u.callback_query.id }).catch(() => {});
  if (!ADMINS.has(String(from.id))) {
    if (!BOT_PASSWORD || u.message?.text?.trim() !== BOT_PASSWORD) {
      console.log(`denied ${from.id} @${from.username ?? '-'}`);
      return send(chat, 'Введи пароль, чтобы править сайт.');
    }
    ADMINS.add(String(from.id));
    grants[from.id] = PASS_TAG;
    writeFileSync(ADMINS_FILE, JSON.stringify(grants));
    console.log(`admin added ${from.id} @${from.username ?? '-'}`);
    await tg('deleteMessage', { chat_id: chat, message_id: u.message.message_id }).catch(() => {}); // don't leave the password in the chat
    await send(chat, 'Пароль верный ✅');
    return mainMenu(chat);
  }
  return u.callback_query ? onCallback(chat, u.callback_query.data ?? '') : onMessage(chat, u.message);
}

let offset = 0;
console.log(`bot up, admins: ${[...ADMINS].join(',') || 'none'}`);
await tg('setMyCommands', { commands: [{ command: 'menu', description: 'Меню' }, { command: 'cancel', description: 'Отмена' }] }).catch(e => console.error(e.message));
for (;;) {
  try {
    const updates = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
    for (const u of updates) {
      offset = u.update_id + 1;
      await handle(u).catch(e => {
        console.error('update', u.update_id, e.message);
        const chat = (u.message ?? u.callback_query?.message)?.chat.id;
        if (chat) send(chat, `Не получилось: ${e.message}`).catch(() => {});
      });
    }
  } catch (e) {
    console.error(e.message);
    await new Promise(r => setTimeout(r, 3000));
  }
}
