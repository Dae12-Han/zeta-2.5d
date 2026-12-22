import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('./official-detector-client.js', import.meta.url), 'utf8');

function setup() {
  const sent = [];
  const handshakes = [];
  const mounted = [];
  const closed = [];
  const timers = new Map();
  let time = 0, nextTimer = 0;
  let port;
  const module = {exports: {}};
  const context = {
    module, URL,
    chrome: {runtime: {getURL: path => 'https://extension.test/' + path}},
    MessageChannel: class {
      constructor() {
        this.port1 = port = {
          postMessage: message => sent.push(structuredClone(message)),
          close: () => closed.push(1)
        };
        this.port2 = {close: () => closed.push(2)};
      }
    },
    setTimeout(callback, delay) {
      const id = ++nextTimer;
      timers.set(id, {deadline: time + delay, callback});
      return id;
    },
    clearTimeout: id => timers.delete(id)
  };
  runInNewContext(source, context);

  let removed = 0;
  const frame = {
    setAttribute() {},
    contentWindow: {postMessage: (...args) => handshakes.push(args)},
    remove: () => removed++
  };
  const root = {
    ownerDocument: {createElement: tag => { assert.equal(tag, 'iframe'); return frame; }},
    append: element => mounted.push(element)
  };
  const client = module.exports.createDetectorClient({root});
  const receive = data => port.onmessage?.({data});
  return {
    client, frame, sent, handshakes, mounted, closed, timers, receive,
    get removed() { return removed; },
    get onmessage() { return port.onmessage; },
    advance(ms) {
      time += ms;
      for (const [id, timer] of timers) {
        if (timer.deadline <= time) {
          timers.delete(id);
          timer.callback();
        }
      }
    },
    load() { frame.onload(); },
    ready() { receive({ready: true}); }
  };
}

test('2A: cancelled before ready requests never cross the port', async () => {
  const env = setup();
  assert.equal(env.mounted.length, 0);
  const old = env.client.detect({url: 'first', outline: false});
  assert.equal(env.mounted.length, 1);
  old.cancel();
  old.cancel();
  assert.equal(await old.promise, null);
  assert.equal(env.timers.size, 0);
  env.load();
  assert.equal(env.handshakes.length, 1);
  assert.deepEqual(env.handshakes[0].slice(0, 2), ['zeta-face-port', 'https://extension.test']);
  assert.equal(env.handshakes[0][2].length, 1);
  env.ready();
  assert.deepEqual(env.sent, []);

  const current = env.client.detect({url: 'second', eyesOnly: true, outline: true});
  env.ready();
  assert.deepEqual(env.sent, [{id: 2, url: 'second', outline: true, eyesOnly: true}]);
  assert.equal(env.mounted.length, 1);
  const result = {face: {eyes: []}, bands: [], coverage: {bits: new Uint8Array([1])}, stage: '얼굴 분석'};
  env.receive({id: 1, face: null});
  env.receive({id: 2, ...result});
  assert.deepEqual(structuredClone(await current.promise), result);
});

test('2A: cancel after send aborts once and late or duplicate responses cannot settle another request', async () => {
  const env = setup();
  const first = env.client.detect({url: 'first'});
  env.load();
  env.ready();
  first.cancel();
  first.cancel();
  assert.equal(await first.promise, null);
  const second = env.client.detect({url: 'second', outline: false});
  first.cancel();
  assert.deepEqual(env.sent.map(message => message?.id ?? null), [1, null, 2]);
  env.receive({id: 1, face: 'late'});
  env.receive({id: 2, face: 'second'});
  const third = env.client.detect({url: 'third'});
  env.receive({id: 2, face: 'duplicate'});
  env.receive({id: 3, face: 'third'});
  assert.equal((await second.promise).face, 'second');
  assert.equal((await third.promise).face, 'third');
  assert.equal(env.timers.size, 0);
});

test('2A: replacing an active request cancels it before sending the next one', async () => {
  const env = setup();
  const first = env.client.detect({url: 'first'});
  env.load();
  env.ready();
  const second = env.client.detect({url: 'second'});
  assert.equal(await first.promise, null);
  assert.equal(env.timers.size, 1);
  assert.deepEqual(env.sent.map(message => message?.id ?? null), [1, null, 2]);
  env.receive({id: 2, face: 'second'});
  assert.equal((await second.promise).face, 'second');
});

for (const sent of [false, true]) {
  test('2A: times out at 15 seconds from detect, sent=' + sent, async () => {
    const env = setup();
    const first = env.client.detect({url: 'slow'});
    env.advance(8000);
    env.load();
    if (sent) env.ready();
    let settled = false;
    first.promise.then(() => { settled = true; });
    env.advance(6999);
    await Promise.resolve();
    assert.equal(settled, false);
    env.advance(1);
    assert.equal((await first.promise).face, null);
    assert.deepEqual(env.sent.map(message => message?.id ?? null), sent ? [1, null] : []);

    const second = env.client.detect({url: 'current'});
    if (!sent) env.ready();
    env.receive({id: 1, face: 'late'});
    env.receive({id: 2, face: 'current'});
    assert.equal((await second.promise).face, 'current');
    assert.equal(env.timers.size, 0);
  });
}

for (const sent of [false, true]) {
  test('2A: dispose clears the request, listener, ports and frame once, sent=' + sent, async () => {
    const env = setup();
    const active = env.client.detect({url: 'active'});
    if (sent) {
      env.load();
      env.ready();
    }
    env.client.dispose();
    env.client.dispose();
    active.cancel();
    env.advance(15000);
    assert.equal(await active.promise, null);
    assert.equal(await env.client.detect({url: 'after'}).promise, null);
    assert.equal(env.timers.size, 0);
    assert.equal(env.onmessage, null);
    assert.equal(env.frame.onload, null);
    assert.equal(env.removed, 1);
    assert.deepEqual(env.closed, sent ? [1] : [1, 2]);
    assert.deepEqual(env.sent.map(message => message?.id ?? null), sent ? [1, null] : []);
  });
}
