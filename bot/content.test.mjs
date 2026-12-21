import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addEvent, cycleStatus, moveUp, removeEvent, setEventField, setLink, setText } from './content.mjs';

const fresh = () => JSON.parse(readFileSync(new URL('../content.json', import.meta.url)));

test('event lifecycle', () => {
  const c = fresh();
  const { id } = addEvent(c, 'Berlin');
  assert.equal(c.events.at(-1).city, 'BERLIN');
  assert.equal(setEventField(c, id, 'date', '12 янв 2027'), null);
  assert.equal(c.events.at(-1).date, '12 янв 2027');
  assert.match(setEventField(c, id, 'url', 'http://x.com'), /https/);
  assert.equal(setEventField(c, id, 'url', 'https://tickets.example/1'), null);
  assert.equal(setEventField(c, id, 'url', '-'), null);
  assert.equal(c.events.at(-1).url, '');
  assert.ok(setEventField(c, id, 'city', '-'));
  assert.ok(setEventField(c, id, 'photo', 'x'));
  cycleStatus(c, id);
  assert.equal(c.events.at(-1).status, 'sale');
  const n = c.events.length;
  moveUp(c, id);
  assert.equal(c.events[n - 2].id, id);
  removeEvent(c, id);
  assert.equal(c.events.length, n - 1);
});

test('texts and links validate', () => {
  const c = fresh();
  assert.equal(setText(c, 'about', 'Абзац 1\n\nАбзац 2'), null);
  assert.ok(setText(c, 'about', '  '));
  assert.ok(setText(c, 'nope', 'x'));
  assert.ok(setLink(c, 'instagram', 'javascript:alert(1)'));
  assert.equal(setLink(c, 'instagram', 'https://instagram.com/x'), null);
});
