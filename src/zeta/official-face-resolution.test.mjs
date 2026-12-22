import assert from 'node:assert/strict';
import {test} from 'node:test';
import faceResolution from './official-face-resolution.js';

const {createFaceResolution} = faceResolution;
const settle = () => new Promise(resolve => setImmediate(resolve));
const bitmap = {width: 100, height: 100};
const item = (token, url = token, size = bitmap) => ({token, url, ...size});
const face = (x, size = bitmap) => ({
  ...size, faceWidth: 30, faceTop: 10, zones: [{part: 'left', x, y: 30, rx: 10, ry: 10}]
});

function setup(overrides = {}) {
  const calls = [];
  const requests = [];
  const results = new Map();
  const stored = new Map();
  const statuses = [];
  let visible = new Set();
  let inFlight = 0, maximum = 0, stale = 0;
  const resolution = createFaceResolution({
    async measureBitmap(token) {
      calls.push(['measure', token]);
      return bitmap;
    },
    async readCalibration(url) {
      calls.push(['storage', url]);
      return stored.get(url);
    },
    detect(options) {
      calls.push(['detect', options.url]);
      maximum = Math.max(maximum, ++inFlight);
      let resolve, live = true;
      const promise = new Promise(done => { resolve = done; });
      const request = {
        ...options,
        cancelled: false,
        complete(result) {
          if (live) inFlight--;
          live = false;
          resolve(result);
        }
      };
      requests.push(request);
      return {promise, cancel() {
        if (live) inFlight--;
        live = false;
        request.cancelled = true;
        // Leave the promise open to simulate a response already on its way.
      }};
    },
    needsOutline: () => true,
    isCurrent: token => visible.has(token),
    onStale: () => { stale++; },
    onResult: (token, result) => results.set(token, {...results.get(token), ...result}),
    onStatus: (...status) => statuses.push(status),
    onReady() {},
    ...overrides
  });
  return {
    resolution, calls, requests, results, stored, statuses,
    get maximum() { return maximum; },
    get stale() { return stale; },
    hide: token => visible.delete(token),
    replace(...items) {
      visible = new Set(items.map(({token}) => token));
      resolution.replace(items);
      return settle();
    }
  };
}

test('2B: measure each actor and prefer saved calibration over matching cache over detection', async () => {
  const env = setup();
  await env.replace(item('original', 'portrait'));
  env.requests[0].complete({face: face(20)});
  await settle();
  await env.replace(item('cache-hit', 'portrait'));
  env.stored.set('portrait', face(35));
  await env.replace(item('saved', 'portrait'));
  env.stored.delete('portrait');
  await env.replace(item('cache-after-save', 'portrait'));
  assert.deepEqual(env.calls, [
    ['measure', 'original'], ['storage', 'portrait'], ['detect', 'portrait'],
    ['measure', 'cache-hit'], ['storage', 'portrait'],
    ['measure', 'saved'], ['storage', 'portrait'],
    ['measure', 'cache-after-save'], ['storage', 'portrait']
  ]);
  assert.equal(env.results.get('cache-hit').face.zones[0].x, 20);
  assert.equal(env.results.get('saved').face.zones[0].x, 35);
  assert.equal(env.results.get('cache-after-save').face.zones[0].x, 20);
});

test('2B: touch, eyes and outline requests run one at a time', async () => {
  const env = setup();
  await env.replace(item('a'), item('b'));
  assert.equal(env.requests.length, 1);
  env.requests[0].complete({face: face(20)});
  await settle();
  assert.equal(env.results.get('a').face.zones[0].x, 20);
  assert.equal(env.resolution.requestEyes('a', {valid: () => true}), null);
  env.requests[1].complete({face: face(25)});
  await settle();
  env.resolution.requestEyes('a', {valid: () => true});
  assert.equal(env.resolution.requestEyes('b', {valid: () => true}), null);
  assert.deepEqual(env.requests.map(({url, eyesOnly, outline}) => [url, eyesOnly, outline]),
    [['a', undefined, true], ['b', undefined, true], ['a', true, true]]);
  env.requests[2].complete({face: {...bitmap, eyes: []}, bands: [1]});
  await settle();
  assert.deepEqual(env.results.get('a').eyes, []);
  assert.deepEqual(env.results.get('a').bands, [1]);
  assert.equal(env.maximum, 1);
});

test('2B: a late response for the same image URL cannot update a replacement actor or its cache', async () => {
  const env = setup();
  await env.replace(item('old', 'portrait'));
  await env.replace(item('current', 'portrait'));
  assert.equal(env.requests[0].cancelled, true);
  env.requests[0].complete({face: face(10)});
  await settle();
  assert.equal(env.results.has('old'), false);
  assert.equal(env.results.has('current'), false);
  env.requests[1].complete({face: face(25)});
  await settle();
  await env.replace(item('from-cache', 'portrait'));
  assert.equal(env.requests.length, 2);
  assert.equal(env.results.get('current').face.zones[0].x, 25);
  assert.equal(env.results.get('from-cache').face.zones[0].x, 25);
  assert.equal(env.maximum, 1);
});

test('2B: saved edits retire an older touch request and eye-only results preserve both calibrated copies', async () => {
  let reads = 0;
  const env = setup({readCalibration: async () => ++reads === 1 ? face(20) : null});
  await env.replace(item('saved', 'portrait'), item('copy', 'portrait'));
  env.resolution.apply('saved', face(40));
  assert.equal(env.requests[0].cancelled, true);
  env.requests[0].complete({face: face(10)});
  await settle();
  env.resolution.requestEyes('saved', {valid: () => true});
  env.resolution.apply('saved', face(45));
  assert.equal(env.requests[1].cancelled, false);
  env.requests[1].complete({face: {...face(10), eyes: []}, bands: [1]});
  await settle();
  for (const token of ['saved', 'copy']) {
    assert.equal(env.results.get(token).face.zones[0].x, 45);
    assert.deepEqual(env.results.get(token).eyes, []);
    assert.deepEqual(env.results.get(token).bands, [1]);
  }
  assert.equal(env.maximum, 1);
});

test('2B: a late storage result is ignored as soon as the scene stops matching the DOM', async () => {
  let completeRead;
  const env = setup({readCalibration: () => new Promise(resolve => { completeRead = resolve; })});
  await env.replace(item('old'));
  env.hide('old');
  completeRead(face(20));
  await settle();
  assert.equal(env.results.size, 0);
  assert.equal(env.stale, 1);
  assert.equal(env.requests.length, 0);
});

test('2B: dimension mismatch misses the cache and unknown dimensions skip calibration lookup', async () => {
  const larger = {width: 200, height: 200};
  const measured = new Map([['first', bitmap], ['larger', larger]]);
  const env = setup({measureBitmap: async token => measured.get(token)});
  await env.replace(item('first', 'portrait'));
  env.requests[0].complete({face: face(25)});
  await settle();
  await env.replace(item('larger', 'portrait', larger));
  env.requests[1].complete({face: face(50, larger)});
  await settle();
  await env.replace(item('unmeasured', 'other'));
  env.requests[2].complete({face: face(30)});
  await settle();
  assert.equal(env.calls.filter(([type]) => type === 'storage').length, 2);
  assert.equal(env.results.get('larger').face.zones[0].x, 50);
  assert.deepEqual(env.results.get('unmeasured').bitmapSize, bitmap);
});

test('2B: the cache keeps the 12 most recently stored images and clears on dispose', async () => {
  const env = setup();
  for (let index = 0; index < 13; index++) {
    await env.replace(item(index));
    env.requests[index].complete({face: face(index)});
    await settle();
  }
  await env.replace(item('recent', 1));
  assert.equal(env.requests.length, 13);
  await env.replace(item('evicted', 0));
  assert.equal(env.requests.length, 14);
  env.resolution.dispose();
  env.requests[13].complete({face: face(50)});
  await settle();
  assert.equal(env.requests[13].cancelled, true);
  assert.equal(env.results.has('evicted'), false);
});
