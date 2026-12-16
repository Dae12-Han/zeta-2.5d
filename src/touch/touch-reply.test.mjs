import test from 'node:test';
import assert from 'node:assert/strict';
import {createTouchReply} from './touch-reply.mjs';
import {gestureCatalog} from './gesture-catalog.mjs';

test('all existing touch actions name the actor, and preview has no composer effect', async () => {
 const writes = [];
 const reply = createTouchReply({name: '튜토리얼', isCurrent: () => true,
  composer: {stage: async text => {writes.push(text); return {text, changed: true};}}});
 for (const [mode, {action}] of Object.entries(gestureCatalog)) {
  const candidate = reply.preview({mode, action});
  assert.ok(candidate.text.includes('튜토리얼의 '));
 }
 assert.deepEqual(writes, []);
 await reply.stage();
 assert.equal(writes.length, 1);
 assert.equal(reply.candidate, null);
});

test('repeated confirmation cannot write twice, and a new gesture survives an older completion', async () => {
 let finish;
 const writes = [];
 const reply = createTouchReply({name: '원본', isCurrent: () => true,
  composer: {stage: text => {writes.push(text); return new Promise(resolve => {finish = resolve;});}}});
 reply.preview({mode: 'cheek', action: gestureCatalog.cheek.action});
 const pending = reply.stage();
 assert.equal(await reply.stage(), null);
 const newCandidate = reply.preview({mode: 'boop', action: gestureCatalog.boop.action});
 finish({changed: true});
 await pending;
 assert.equal(writes.length, 1);
 assert.equal(reply.candidate, newCandidate);
});

test('failed writes retain the preview for manual inspection, never retry automatically', async () => {
 let writes = 0;
 const reply = createTouchReply({name: '원본', isCurrent: () => true,
  composer: {stage: async () => {writes++; throw new Error('editor rejected');}}});
 const candidate = reply.preview({mode: 'cheek', action: gestureCatalog.cheek.action});
 await assert.rejects(reply.stage(), /editor rejected/);
 assert.equal(reply.candidate, candidate);
 assert.equal(reply.busy, false);
 assert.equal(writes, 1);
});

test('replaced rooms and disposed scenes cannot stage or accept stale completions', async () => {
 let current = true;
 let finish;
 const reply = createTouchReply({name: '원본', isCurrent: () => current,
  composer: {stage: () => new Promise(resolve => {finish = resolve;})}});
 reply.preview({mode: 'cheek', action: gestureCatalog.cheek.action});
 const pending = reply.stage();
 current = false;
 finish({changed: true});
 await assert.rejects(pending, {code: 'room_changed'});
 await assert.rejects(reply.stage(), {code: 'room_changed'});
 reply.dispose();
 assert.throws(() => reply.preview({mode: 'cheek', action: 'x'}), {code: 'room_changed'});
});
