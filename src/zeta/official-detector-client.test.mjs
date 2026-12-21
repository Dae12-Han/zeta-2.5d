import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('./official-detector-client.js', import.meta.url), 'utf8');
const request = {url: 'portrait.webp', outline: false};

function fixture() {
  const frames = [], channels = [], timers = new Map();
  let now = 0;
  const root = {append(frame) { frames.push(frame); }};
  const context = {
    URL,
    chrome: {runtime: {getURL: path => 'https://extension.example/' + path}},
    document: {createElement(tag) {
      assert.equal(tag, 'iframe');
      const frame = new EventTarget();
      frame.setAttribute = (name, value) => { frame[name] = value; };
      frame.handshakes = [];
      frame.contentWindow = {postMessage(...args) { frame.handshakes.push(args); }};
      frame.removed = 0;
      frame.remove = () => frame.removed++;
      return frame;
    }},
    MessageChannel: class {
      constructor() {
        this.port1 = {sent: [], postMessage(value) { this.sent.push(structuredClone(value)); },
          closed: 0, close() { this.closed++; }};
        this.port2 = {closed: 0, close() { this.closed++; }};
        channels.push(this);
      }
    },
    setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); }
  };
  runInNewContext(source, context);
  const client = context.ZetaOfficialDetectorClient.createDetectorClient({root});
  function tick(ms) {
    now += ms;
    for (const [fn, due] of timers) {
      if (now >= due) {
        timers.delete(fn);
        fn();
      }
    }
  }
  const load = () => frames.at(-1).dispatchEvent(new Event('load'));
  const reply = data => channels.at(-1).port1.onmessage({data});
  return {...client, frames, channels, timers, tick, load, reply};
}

test('lazy handshake, one send per ready port and only the matching geometry reaches the caller', async () => {
  const f = fixture();
  assert.equal(f.frames.length, 0);
  assert.equal(f.channels.length, 0);
  const first = f.detect(request);
  const [frame] = f.frames;
  const [{port1, port2}] = f.channels;
  assert.equal(frame.src, 'https://extension.example/src/character/detect.html');
  assert.ok(frame.hidden && frame.tabIndex === -1 && frame['aria-hidden'] === 'true');
  f.load();
  f.load();
  assert.equal(frame.handshakes.length, 1);
  const [name, origin, ports] = frame.handshakes[0];
  assert.equal(name, 'zeta-face-port');
  assert.equal(origin, 'https://extension.example');
  assert.equal(ports.length, 1);
  assert.equal(ports[0], port2);
  assert.deepEqual(port1.sent, []);
  f.reply({ready: true});
  f.reply({ready: true});
  const {id} = port1.sent[0];
  assert.deepEqual(port1.sent, [{id, ...request}]);
  f.reply({id: id + 1, face: 'wrong'});
  assert.equal(f.timers.size, 1);
  const result = {face: {zones: []}, bands: [[0, 1]], coverage: {bits: Uint8Array.of(1)}, stage: '분석'};
  f.reply({id, ...result});
  assert.deepEqual(structuredClone(await first.promise), result);
  assert.equal(f.timers.size, 0);
  const outline = f.detect({...request, coverageOnly: true, outline: true});
  const next = port1.sent[1].id;
  assert.notEqual(next, id);
  assert.deepEqual(port1.sent[1], {id: next, url: request.url, coverageOnly: true, outline: true});
  first.cancel();
  f.reply({id, face: 'duplicate'});
  f.reply({id: next, face: null, stage: '응답 403'});
  assert.equal((await outline.promise).stage, '응답 403');
  assert.equal(port1.sent.length, 2);
  assert.equal(f.frames.length, 1);
  f.dispose();
});

test('cancel before readiness never sends the retired request, even on a late handshake', async () => {
  const f = fixture();
  const old = f.detect(request);
  old.cancel();
  old.cancel();
  assert.equal((await old.promise).face, null);
  assert.equal(f.timers.size, 0);
  f.load();
  f.reply({ready: true});
  assert.deepEqual(f.channels[0].port1.sent, []);
  f.dispose();
});

test('15 seconds includes loading and ready wait, and an unsent timeout sends no cancellation', async () => {
  const f = fixture();
  const first = f.detect(request);
  f.tick(14999);
  assert.equal(f.timers.size, 1);
  f.tick(1);
  assert.equal((await first.promise).face, null);
  f.load();
  f.reply({ready: true});
  const {sent} = f.channels[0].port1;
  assert.deepEqual(sent, []);
  f.dispose();
});

test('a sent timeout cancels once, including time spent waiting, and cannot finish the next job', async () => {
  const f = fixture();
  const old = f.detect(request);
  f.tick(12000);
  f.load();
  f.reply({ready: true});
  const {sent} = f.channels[0].port1;
  f.tick(2999);
  assert.equal(sent.length, 1);
  f.tick(1);
  assert.equal((await old.promise).face, null);
  assert.equal(sent[1], null);
  const current = f.detect({...request, coverageOnly: true});
  f.reply({id: sent[0].id, face: 'late'});
  old.cancel();
  assert.equal(f.timers.size, 1);
  f.reply({id: sent[2].id, face: {eyes: []}});
  assert.ok((await current.promise).face.eyes);
  assert.equal(sent.length, 3);
  f.dispose();
});

test('superseding and cancelling sent requests settle each once and ignore stale timers and callbacks', async () => {
  const f = fixture();
  const first = f.detect(request);
  f.load();
  f.reply({ready: true});
  const [expired] = f.timers.keys();
  const second = f.detect(request);
  const {sent} = f.channels[0].port1;
  assert.equal((await first.promise).face, null);
  assert.equal(sent[1], null);
  first.cancel();
  expired();
  f.reply({id: sent[0].id, face: 'stale'});
  assert.equal(sent.length, 3, 'only the new owner may cancel the second request');
  assert.equal(f.timers.size, 1);
  second.cancel();
  second.cancel();
  assert.equal((await second.promise).face, null);
  assert.equal(sent.length, 4);
  assert.equal(sent[3], null);
  assert.equal(f.timers.size, 0);
  f.dispose();
});

for (const ready of [false, true]) test('dispose retires each resource once, ready=' + ready, async () => {
  const f = fixture();
  const job = f.detect(request);
  const [{port1, port2}] = f.channels;
  const late = port1.onmessage;
  if (ready) {
    f.load();
    f.reply({ready: true});
  }
  f.dispose();
  f.dispose();
  f.load();
  late({data: {ready: true}});
  assert.equal((await job.promise).face, null);
  assert.equal((await f.detect(request).promise).face, null);
  assert.equal(f.frames.length, 1);
  assert.equal(f.frames[0].handshakes.length, Number(ready));
  assert.equal(f.frames[0].removed, 1);
  assert.equal(f.timers.size, 0);
  assert.equal(port1.onmessage, null);
  assert.equal(port1.closed, 1);
  assert.equal(port2.closed, ready ? 0 : 1);
  assert.equal(port1.sent.length, ready ? 2 : 0);
  if (ready) assert.equal(port1.sent.at(-1), null);
});

for (const failure of ['handshake', 'send']) test('a failed ' + failure + ' permits a fresh connection', async () => {
  const f = fixture();
  const first = f.detect(request);
  const {port1, port2} = f.channels[0];
  const late = port1.onmessage;
  const target = failure === 'handshake' ? f.frames[0].contentWindow : port1;
  target.postMessage = () => { throw new Error('unavailable'); };
  f.load();
  if (failure === 'send') f.reply({ready: true});
  assert.equal((await first.promise).face, null);
  assert.equal(port1.closed, 1);
  assert.equal(port2.closed, Number(failure === 'handshake'));
  assert.equal(f.timers.size, 0);
  assert.equal(f.frames[0].removed, 1);
  const retry = f.detect(request);
  late({data: {ready: true}});
  const {sent} = f.channels[1].port1;
  assert.deepEqual(sent, []);
  f.load();
  f.reply({ready: true});
  late({data: {id: sent[0].id, face: null}});
  assert.equal(f.timers.size, 1, 'only the new port may resolve the retry');
  f.reply({id: sent[0].id, face: {zones: []}});
  assert.ok((await retry.promise).face.zones);
  f.dispose();
});
