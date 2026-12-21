// Pure edits of content.json. The bot reads the file, applies one of these, writes it back.

export const EVENT_FIELDS = {
  city: 'Город (крупно на плитке)',
  line: 'Строка на плитке',
  title: 'Заголовок',
  date: 'Дата',
  place: 'Место · цена · возраст',
  url: 'Ссылка на билеты',
};

export const TEXTS = {
  heroSub: 'Подзаголовок на главной',
  about: 'О нас',
  notifyText: 'Текст «Узнать первым»',
  merchTitle: 'Мерч: название',
  merchDesc: 'Мерч: описание',
  merchPrice: 'Мерч: цена',
  merchNote: 'Мерч: подпись под кнопкой',
};

export const LINKS = {
  instagram: 'Instagram',
  telegram: 'Telegram-канал',
  merch: 'Кнопка «Купить мерч»',
};

export const STATUSES = { sale: 'Продажа', soldout: 'Sold out', soon: 'Скоро' };
const NEXT_STATUS = { sale: 'soldout', soldout: 'soon', soon: 'sale' };
const MAX_LEN = 2000;

const clean = v => String(v ?? '').trim();
const urlError = v => (v === '' || /^https:\/\/\S+$/.test(v) ? null : 'Ссылка должна начинаться с https://');
const event = (c, id) => c.events.find(e => e.id === id);

/** "-" clears a field. Returns an error message or null. */
export function setEventField(c, id, field, value) {
  const ev = event(c, id);
  if (!ev) return 'Событие не найдено';
  if (!(field in EVENT_FIELDS)) return 'Нет такого поля';
  let v = clean(value);
  if (v === '-') v = '';
  if (v.length > MAX_LEN) return 'Слишком длинно';
  if (field === 'city') {
    if (!v) return 'Город не может быть пустым';
    v = v.toUpperCase();
  }
  if (field === 'url') {
    const err = urlError(v);
    if (err) return err;
  }
  ev[field] = v;
  return null;
}

export function addEvent(c, city) {
  const name = clean(city);
  if (!name || name.length > 60) return { error: 'Напиши название города' };
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12) || 'ev';
  const id = `${slug}${Date.now().toString(36).slice(-4)}`;
  c.events.push({ id, city: name.toUpperCase(), line: 'Дата скоро', title: name, date: 'Дата скоро', place: '', status: 'soon', url: '', photo: '' });
  return { id };
}

export function cycleStatus(c, id) {
  const ev = event(c, id);
  if (ev) ev.status = NEXT_STATUS[ev.status] ?? 'soon';
}

export function moveUp(c, id) {
  const i = c.events.findIndex(e => e.id === id);
  if (i > 0) [c.events[i - 1], c.events[i]] = [c.events[i], c.events[i - 1]];
}

export function removeEvent(c, id) {
  c.events = c.events.filter(e => e.id !== id);
}

export function setPhoto(c, id, path) {
  const ev = event(c, id);
  if (ev) ev.photo = path;
}

export function setText(c, key, value) {
  if (!(key in TEXTS)) return 'Нет такого текста';
  const v = clean(value);
  if (!v) return 'Текст не может быть пустым';
  if (v.length > MAX_LEN) return 'Слишком длинно';
  c.texts[key] = v;
  return null;
}

export function setLink(c, key, value) {
  if (!(key in LINKS)) return 'Нет такой ссылки';
  const v = clean(value);
  const err = urlError(v) || (v ? null : 'Ссылка не может быть пустой');
  if (err) return err;
  c.links[key] = v;
  return null;
}

export function describeEvent(ev) {
  return [
    `${ev.city} — ${STATUSES[ev.status] ?? ev.status}`,
    ...Object.entries(EVENT_FIELDS).filter(([k]) => k !== 'city').map(([k, label]) => `${label}: ${ev[k] || '—'}`),
    `Фото: ${ev.photo ? 'есть' : 'нет (цветная плитка)'}`,
  ].join('\n');
}
