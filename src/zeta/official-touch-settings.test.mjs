import test from 'node:test';
import assert from 'node:assert/strict';
import settingsApi from './official-touch-settings.js';

function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return {promise, resolve, reject};
}

function setup({read = async () => undefined, write = async () => {}} = {}) {
  const events = [];
  const settings = settingsApi.createTouchSettings({
    read, write,
    onChange: () => events.push(settings.enabled),
    onError: operation => events.push(operation),
  });
  return {settings, events};
}

test('missing and removed settings enable touch, stored false disables it', async () => {
  const {settings, events} = setup({read: async () => false});
  await settings.load();
  settings.apply(undefined);
  assert.deepEqual(events, [false, true]);
  const fresh = setup();
  await fresh.settings.load();
  assert.equal(fresh.settings.enabled, true);
});

test('a toggle takes effect immediately and a current write failure rolls back once', async () => {
  const save = deferred();
  const writes = [];
  const {settings, events} = setup({write(value) { writes.push(value); return save.promise; }});
  await settings.load();
  const pending = settings.toggle();
  assert.deepEqual(events, [true, false]);
  assert.deepEqual(writes, [false]);
  save.reject(new Error('quota'));
  await pending;
  assert.deepEqual(events, [true, false, true, 'write']);
  assert.equal(settings.enabled, true);
});

test('a superseded write cannot roll back or replace the new session notice', async () => {
  for (const outcome of ['resolve', 'reject']) {
    const save = deferred();
    const {settings, events} = setup({write: () => save.promise});
    await settings.load();
    const pending = settings.toggle();
    settings.apply(true);
    events.push('new session');
    save[outcome]();
    await pending;
    assert.deepEqual(events, [true, false, true, 'new session']);
  }
});

test('a storage confirmation of the optimistic value prevents a stale rollback', async () => {
  const save = deferred();
  const {settings, events} = setup({write: () => save.promise});
  await settings.load();
  const pending = settings.toggle();
  settings.apply(false);
  save.reject(new Error('late failure'));
  await pending;
  assert.equal(settings.enabled, false);
  assert.deepEqual(events, [true, false, false]);
});

test('a current read failure disables touch and reports the error', async () => {
  const {settings, events} = setup({read: async () => { throw new Error('read'); }});
  settings.apply(true);
  await settings.load();
  assert.deepEqual(events, [true, false, 'read']);
});

test('an older read cannot overwrite a change or a more recent restore', async () => {
  for (const outcome of ['resolve', 'reject']) {
    for (const source of ['storage', 'restore', 'toggle']) {
      const first = deferred();
      const reads = [first.promise, Promise.resolve(true)];
      const {settings, events} = setup({read: () => reads.shift()});
      const pending = settings.load();
      if (source === 'storage') settings.apply(true);
      if (source === 'restore') await settings.load();
      if (source === 'toggle') await settings.toggle();
      first[outcome](false);
      await pending;
      assert.deepEqual(events, [true]);
    }
  }
});

test('an earlier read is ignored even if it settles while a newer restore is pending', async () => {
  for (const outcome of ['resolve', 'reject']) {
    const first = deferred();
    const latest = deferred();
    const reads = [first.promise, latest.promise];
    const {settings, events} = setup({read: () => reads.shift()});
    const older = settings.load();
    const newer = settings.load();

    first[outcome](false);
    await older;
    assert.deepEqual(events, []);

    latest.resolve(true);
    await newer;
    assert.deepEqual(events, [true]);
    assert.equal(settings.enabled, true);
  }
});
