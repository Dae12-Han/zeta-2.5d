import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {AppearanceSession, appearanceKey} from '../character/appearance-session.mjs';
import {NovelView} from '../scene/novel.mjs';
import {SceneModeSession} from '../scene/scene-mode-session.mjs';
import {ZetaLink} from '../zeta/link.mjs';

const panel = readFileSync(new URL('./panel.mjs', import.meta.url), 'utf8');
const syncCode = panel.slice(panel.indexOf('function restoreAppearance()'), panel.indexOf('async function prepare('));
const origin = 'https://zeta-ai.io';
const original = {id: 1, url: origin + '/ko/rooms/first'};
const creator = {id: 2}; // Chrome can omit the URL when the extension has no access to it.
const second = {id: 2, url: origin + '/ko/rooms/second'};
const firstAvatar = {url: 'https://image.zeta-ai.io/first', name: '하루'};
const lastAvatar = {url: 'https://image.zeta-ai.io/last', name: '봄'};

class Option {
 constructor(textContent, value) {
  Object.assign(this, {textContent, value});
 }
}

function makePanel() {
 let active = original;
 const context = {key: 'first', draft: '제타 입력', avatars: [firstAvatar, lastAvatar], story: [], editable: true};
 const anotherContext = {...context, key: 'second', draft: '다른 방 입력', avatars: [lastAvatar]};
 const requests = [];
 const link = new ZetaLink({tabs: {
  query: async () => [active],
  async sendMessage(id, {type}) {
   requests.push([id, type]);
   if (type === 'room-location') throw new Error('Could not establish connection.');
   assert.equal(type, 'context');
   return {ok: true, context: id === original.id ? context : anotherContext};
  }
 }});

 const select = {
  options: [],
  selectedIndex: -1,
  get selectedOptions() { return [this.options[this.selectedIndex]].filter(Boolean); },
  replaceChildren(...options) { this.options = options; this.selectedIndex = options.length ? 0 : -1; },
  get value() { return this.selectedOptions[0]?.value ?? ''; },
  set value(value) { this.selectedIndex = this.options.findIndex(option => option.value === value); }
 };
 const controls = new Map(['#connection', '#send', '#appearance-target', '#expression-base',
  '#expression-joy', '#apply-expressions', '#use-silver', '#use-profile'].map(id => [id, {}]));
 controls.set('#character', select);

 const saved = new Map();
 const appearance = new AppearanceSession({
  store: {
   get: async key => saved.get(key),
   put: async (key, value) => saved.set(key, value)
  },
  present: async () => true,
  report() {}
 });
 const novel = Object.assign(Object.create(NovelView.prototype), {
  input: {value: ''}, chip: {hidden: true}, timeline: {reset() {}, update() {}},
  compose() {}, render() {}, renderConflict() {},
  clear() { this.accept(); this.input.disabled = true; }
 });
 const sceneModes = new SceneModeSession({participants: {}});
 const env = vm.createContext({
  Option, link, appearance, appearanceKey, novel, sceneModes, isFixture: false,
  identity: binding => binding ? [binding.tabId, binding.url, binding.context.key].join('|') : '',
  $: id => controls.get(id), document: {body: {dataset: {}}},
  binding: null, pendingId: null, uncertain: null, epoch: 0, characterRevision: 0, portraitEpoch: 0,
  readingRevision: '', latestReplyId: '', syncing: false, preparing: false, submitting: false,
  connectionPaused: false, say() {}, update() {}, expression: {clear() {}},
  gestures: {setLoading() {}, draft: {}}
 });
 vm.runInContext(syncCode, env);
 return {env, context, select, controls, requests, saved,
  activate(tab) { active = tab; },
  async selectFirstAvatar() { select.value = firstAvatar.url; await env.restoreAppearance(); }
 };
}

test('initial connection uses the latest reply avatar instead of the last participant first seen', async () => {
 const f = makePanel();
 f.context.preferredAvatar = firstAvatar.url;
 await f.env.sync();
 assert.equal(f.controls.get('#appearance-target').textContent, firstAvatar.name);
 assert.equal(f.env.appearance.key, appearanceKey(firstAvatar));

 f.select.value = lastAvatar.url;
 await f.env.restoreAppearance();
 await f.env.sync();
 assert.equal(f.controls.get('#appearance-target').textContent, lastAvatar.name);
});

test('a creator tab round trip preserves the scene draft, settings, character and selected file', async () => {
 const f = makePanel();
 await f.env.sync();
 await f.selectFirstAvatar();
 f.env.sceneModes.enter('settings');
 f.env.novel.input.value = '장면에만 쓴 초안';
 f.env.novel.dirty = true;
 f.controls.get('#expression-base').value = '선택한 파일';
 const assertPreserved = () => {
  assert.equal(f.env.novel.input.value, '장면에만 쓴 초안');
  assert.equal(f.env.sceneModes.mode, 'settings');
  assert.equal(f.select.value, firstAvatar.url);
  assert.equal(f.controls.get('#appearance-target').textContent, firstAvatar.name);
  assert.equal(f.controls.get('#expression-base').value, '선택한 파일');
  assert.equal(f.env.appearance.key, appearanceKey(firstAvatar));
 };

 f.activate(creator);
 await f.env.sync();
 assertPreserved();
 assert.equal(f.controls.get('#send').disabled, true);
 assert.equal(f.controls.get('#apply-expressions').disabled, true);
 await assert.rejects(f.env.link.bound(f.env.binding, {type: 'send'}), /제타 대화방/);
 assert.deepEqual(f.requests.filter(([id]) => id === creator.id), [
  [creator.id, 'room-location'], [creator.id, 'room-location']
 ]);

 f.activate(original);
 await f.env.sync();
 assertPreserved();
 assert.equal(f.controls.get('#apply-expressions').disabled, false);
 assert.equal(f.context.draft, '제타 입력');
});

test('the paused scene connects to a different room, and leaving that room in its own tab clears the binding', async () => {
 const f = makePanel();
 await f.env.sync();
 await f.selectFirstAvatar();
 f.env.novel.input.value = '이전 방 초안';
 f.env.novel.dirty = true;

 f.activate(creator);
 await f.env.sync();
 f.activate(second);
 await f.env.sync();
 assert.equal(f.env.binding.context.key, 'second');
 assert.equal(f.env.novel.input.value, '다른 방 입력');
 assert.equal(f.env.appearance.key, appearanceKey(lastAvatar));

 f.activate({id: second.id, url: origin + '/ko/creator-center'});
 await f.env.sync();
 assert.equal(f.env.binding, null);
 assert.equal(f.env.appearance.key, null);
 assert.equal(f.env.novel.input.value, '');
});

test('a name-only avatar change updates the selected name, clears old picks and saves under the new key', async () => {
 const f = makePanel();
 await f.env.sync();
 await f.selectFirstAvatar();
 const jpeg = new Blob(['test'], {type: 'image/jpeg'});
 f.saved.set(appearanceKey(firstAvatar), {kind:'sample'});
 f.controls.get('#expression-base').value = '이전 대상 파일';
 const renamed = {...firstAvatar, name: '새 이름'};
 f.context.avatars = [renamed, lastAvatar]; // URL list and order stay the same.

 await f.env.sync();
 assert.equal(f.select.selectedOptions[0].textContent, renamed.name);
 assert.equal(f.controls.get('#appearance-target').textContent, renamed.name);
 assert.equal(f.controls.get('#expression-base').value, '');
 await f.env.appearance.apply({kind:'files', base:jpeg});
 assert.equal(f.saved.get(appearanceKey(renamed)).base, jpeg);
 assert.deepEqual(f.saved.get(appearanceKey(firstAvatar)), {kind:'sample'});
});
