import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import api from './official-face-resolution.js';

const size = {width: 100, height: 200};
const item = (url = 'a', dimensions = size) => ({token: Symbol(url), url, ...dimensions});
const face = (x, dimensions = size) => ({
  ...dimensions, faceWidth: 60, faceTop: 30,
  zones: [{part: 'hair', x, y: 10, rx: 5, ry: 6}]
});
const position = result => result.face.zones[0].x;

function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return {promise, resolve, reject};
}

function fixture(overrides = {}) {
  const results = new Map(), ready = [], statuses = [], calls = [], jobs = [];
  const ports = {
    isCurrent: () => true,
    needsOutline: () => false,
    measureBitmap: async () => size,
    readCalibration: async () => null,
    detect(request) {
      const job = {...deferred(), cancelled: 0};
      jobs.push(job);
      return {promise: job.promise, cancel: () => job.cancelled++};
    },
    onResult: (token, result) => results.set(token, result),
    onReady: tokens => ready.push(tokens),
    onStatus: code => statuses.push(code),
    ...overrides
  };
  const resolution = api.createFaceResolution({...ports, detect(request) {
    calls.push(request);
    return ports.detect(request);
  }});
  return {...resolution, results, ready, statuses, calls, jobs};
}

test('saved coordinates precede a warm cache, read failures use cache before detection', async () => {
  let mode = 'normal';
  const f = fixture({
    async readCalibration() {
      if (mode === 'failed') throw new Error('offline');
      return mode === 'saved' ? face(70) : null;
    },
    detect: () => ({promise: Promise.resolve({face: face(20)}), cancel() {}})
  });
  const a = item();
  await f.replace([a]);
  assert.equal(position(f.results.get(a.token)), 20);
  mode = 'saved';
  const b = item();
  await f.replace([b]);
  assert.equal(position(f.results.get(b.token)), 70);
  f.apply(b.token, face(80));
  assert.equal(position(f.results.get(b.token)), 80);
  await f.replace([]);
  mode = 'failed';
  const c = item();
  await f.replace([c]);
  assert.equal(position(f.results.get(c.token)), 20);
  assert.equal(f.calls.length, 1);
  await f.replace([item('new')]);
  assert.deepEqual(f.calls.map(call => call.url), ['a', 'new']);
  assert.equal(f.statuses.filter(code => code === 'readFailed').length, 2);
});

test('each copy is measured, shared only at matching bitmap size and scaled to its own density', async () => {
  const a = item(), b = item('a', {width: 50, height: 100}), c = item();
  const large = {width: 200, height: 400};
  const measured = [];
  const f = fixture({measureBitmap(token) {
    measured.push(token);
    return token === c.token ? large : size;
  }});
  const pending = f.replace([a, b, c]);
  await setImmediate();
  assert.equal(f.jobs.length, 1);
  assert.equal(f.requestEyes(a.token, {}), null);
  f.jobs[0].resolve({face: face(20)});
  await setImmediate();
  assert.deepEqual(measured, [a.token, b.token, c.token]);
  assert.equal(f.jobs.length, 2);
  assert.equal(position(f.results.get(b.token)), 10);
  assert.equal(f.ready.length, 0);
  f.jobs[1].resolve({face: face(60, large)});
  await pending;
  assert.deepEqual(f.ready, [[a.token, b.token, c.token]]);
  f.apply(b.token, face(25, {width: 50, height: 100}));
  assert.deepEqual([a, b, c].map(actor => position(f.results.get(actor.token))), [50, 25, 30]);
});

test('the 13th URL evicts the oldest automatic entry and refresh moves an existing key to the end', async () => {
  let bitmap = size;
  const f = fixture({
    measureBitmap: () => bitmap,
    detect: () => ({promise: Promise.resolve({face: face(10, bitmap)}), cancel() {}})
  });
  const visit = url => f.replace([item(url)]);
  for (let i = 0; i < 12; i++) await visit(String(i));
  bitmap = {width: 200, height: 400};
  await visit('0');
  await visit('12');
  await visit('0');
  bitmap = size;
  await visit('2');
  assert.equal(f.calls.length, 14);
  await visit('1');
  assert.equal(f.calls.length, 15);
});

test('failure to measure skips storage and recovers from detection, failed faces remain editable', async () => {
  let reads = 0;
  const f = fixture({
    measureBitmap(token) { if (token === a.token) throw new Error('decode'); return size; },
    readCalibration() { reads++; return null; }
  });
  const a = item(), b = item('b');
  const batch = f.replace([a, b]);
  await setImmediate();
  assert.equal(reads, 0);
  f.jobs[0].resolve({face: face(20)});
  await setImmediate();
  assert.deepEqual(f.results.get(a.token).bitmapSize, size);
  assert.equal(reads, 1);
  f.jobs[1].resolve({face: null, stage: 'unavailable'});
  await batch;
  assert.equal(f.results.get(b.token).face, null);
  assert.equal(f.results.get(b.token).stage, 'unavailable');
  assert.equal(f.statuses.at(-1), 'partial');
  f.apply(b.token, face(30));
  assert.equal(f.statuses.at(-1), 'ready');
  assert.equal(position(f.results.get(b.token)), 30);
});

for (const phase of ['measureBitmap', 'readCalibration', 'detect']) {
  for (const failed of [false, true]) test('retired ' + phase + ' after replacement, failure=' + failed, async () => {
    const gate = deferred();
    let reads = 0;
    const f = fixture({
      measureBitmap: () => phase === 'measureBitmap' ? gate.promise : size,
      readCalibration() { reads++; return phase === 'readCalibration' ? gate.promise : null; }
    });
    const a = item();
    const previous = f.replace([a, item('never')]);
    await setImmediate();
    await f.replace([]);
    const before = f.statuses.slice();
    if (phase === 'detect') assert.equal(f.jobs[0].cancelled, 1);
    const task = phase === 'detect' ? f.jobs[0] : gate;
    if (failed) task.reject(new Error('late'));
    else task.resolve(phase === 'detect' ? {face: face(50)} : phase === 'measureBitmap' ? size : face(50));
    // A stale continuation must not leave the test waiting for a second detector.
    await setImmediate();
    assert.equal(reads, Number(phase !== 'measureBitmap'));
    assert.equal(f.calls.length, Number(phase === 'detect'));
    await previous;
    assert.equal(f.results.size, 0);
    assert.deepEqual(f.ready, [[]]);
    assert.deepEqual(f.statuses, before);
    if (phase === 'detect') {
      const fresh = f.replace([item()]);
      await setImmediate();
      assert.equal(f.jobs.length, 2, 'a stale success cannot populate the cache');
      f.jobs[1].resolve({face: face(10)});
      await fresh;
    }
  });
}

test('T50: saved copies share coverage even without landmarks, without retrying or replacing edits', async () => {
  const a = item(), b = item();
  const f = fixture({readCalibration: () => face(30)});
  await f.replace([a, b]);
  assert.equal(f.requestOutline(), null);
  const job = f.requestOutline(undefined, b.token);
  assert.deepEqual(f.calls, [{url: 'a', outline: false, eyesOnly: true}]);
  f.apply(a.token, face(42));
  const coverage = {...size, cols: 1, rows: 1, bits: Uint8Array.of(1)};
  f.jobs[0].resolve({face: null, coverage});
  await job.promise;
  for (const actor of [a, b]) {
    const result = f.results.get(actor.token);
    assert.equal(position(result), 42);
    assert.equal(result.coverage, coverage);
    assert.equal(f.requestOutline(undefined, actor.token), null);
  }
  const c = item();
  await f.replace([c]);
  assert.equal(f.results.get(c.token).coverage, coverage);
  assert.equal(position(f.results.get(c.token)), 30);
  assert.equal(f.calls.length, 1);
});

test('T50: automatic coverage must match the bitmap and a failed attempt is final', async () => {
  const a = item();
  const f = fixture();
  const batch = f.replace([a]);
  await setImmediate();
  f.jobs[0].resolve({face: face(10), coverage: {...size, width: 101}});
  await batch;
  assert.equal(f.results.get(a.token).coverage, null);
  assert.equal(f.requestOutline(undefined, a.token), null);
  assert.equal(f.calls.length, 1);
});

test('late eyes update matching copies without replacing edits or starting a second request', async () => {
  const a = item(), b = item();
  const f = fixture({readCalibration: () => face(10), needsOutline: () => true});
  await f.replace([a, b]);
  assert.equal(f.calls.length, 0);
  const job = f.requestOutline();
  assert.equal(f.requestEyes(b.token, {}), null);
  assert.deepEqual(f.calls, [{url: 'a', outline: true, eyesOnly: true}]);
  f.apply(a.token, face(42));
  const eyes = [{center: {x: 10, y: 20}, radius: 2, outline: []}];
  f.jobs[0].resolve({face: {...size, eyes}, bands: [[0, 1]]});
  await job.promise;
  for (const actor of [a, b]) {
    const result = f.results.get(actor.token);
    assert.equal(position(result), 42);
    assert.deepEqual(result.eyes, eyes);
    assert.deepEqual(result.bands, [[0, 1]]);
  }
  assert.equal(f.requestOutline(), null);
  assert.equal(f.requestEyes(a.token, {}), null);
});

test('invalid, cancelled and failed eye jobs preserve the face and only failures suppress retries', async () => {
  const a = item();
  const f = fixture({readCalibration: () => face(30)});
  await f.replace([a]);
  const first = f.requestEyes(a.token, {valid: () => false});
  f.jobs[0].resolve({face: {...size, eyes: []}});
  await first.promise;
  assert.equal(f.results.get(a.token).eyes, undefined);
  const next = f.requestEyes(a.token, {});
  f.cancelEyes();
  next.cancel();
  assert.equal(f.jobs[1].cancelled, 1);
  const last = f.requestEyes(a.token, {outline: true});
  f.jobs[1].reject(new Error('retired'));
  await next.promise;
  assert.equal(f.results.get(a.token).eyes, undefined);
  f.jobs[2].resolve({face: null});
  await last.promise;
  assert.equal(f.results.get(a.token).eyes, null);
  assert.equal(f.results.get(a.token).bands, null);
  assert.equal(position(f.results.get(a.token)), 30);
  assert.equal(f.requestEyes(a.token, {outline: true}), null);
});

test('an outdated scene or a disposed session cannot publish a result or restart work', async () => {
  let current = true;
  const f = fixture({isCurrent: () => current});
  const a = item();
  const stale = f.replace([a]);
  await setImmediate();
  current = false;
  f.jobs[0].resolve({face: face(10)});
  await stale;
  assert.equal(f.results.size, 0);
  current = true;
  const last = f.replace([item()]);
  await setImmediate();
  f.dispose();
  f.dispose();
  assert.equal(f.jobs[1].cancelled, 1);
  f.jobs[1].resolve({face: face(30)});
  await last;
  await f.replace([item()]);
  assert.equal(f.ready.length, 0);
  assert.equal(f.results.size, 0);
  assert.equal(f.calls.length, 2);
});

test('a watch can cancel synchronously while its records are checked', async () => {
  const a = item();
  const f = fixture({readCalibration: () => face(40)});
  await f.replace([a]);
  const job = f.requestEyes(a.token, {valid() { job.cancel(); return true; }});
  f.jobs[0].resolve({face: {...size, eyes: []}});
  await job.promise;
  assert.equal(f.results.get(a.token).eyes, undefined);
  assert.equal(position(f.results.get(a.token)), 40);
});
