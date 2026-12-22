import assert from 'node:assert/strict';
import {test} from 'node:test';
import playerSession from './official-player-session.js';

const {createPlayerSession} = playerSession;

function setup() {
  const events = [];
  const mounts = [];
  const log = (...event) => events.push(event);
  const plan = {};
  const session = createPlayerSession({
    resetBinding: () => log('reset'),
    showToggle: enabled => log('show', enabled),
    detachToggle: () => log('detach'),
    notify: code => log('notice', code),
    mount(room, lifetime) {
      if (plan.failMount) throw new Error('mount failed');
      const mount = {...lifetime, room, edits: []};
      const generation = mounts.push(mount);
      log('mount', room, generation);
      return {
        stop: () => log('stop', generation, lifetime.isCurrent()),
        cancelTouch: () => log('cancelTouch', generation, lifetime.isEditing()),
        pause: paused => log('pause', generation, paused),
        prepareEdit(token) {
          if (token === 'missing') return null;
          const edit = {};
          mount.edits.push(edit);
          return {
            open(close) {
              edit.close = close;
              log('open', token);
              plan.open?.(close);
            },
            dispose() {
              log('dispose', token);
              edit.close?.(null);
              plan.dispose?.();
            },
            apply(face) {
              log('apply', token, face);
              return true;
            }
          };
        }
      };
    }
  });
  return {session, events, mounts, plan};
}

test('1A-1: only room changes reset the binding and each generation stops once', () => {
  const {session, events, mounts} = setup();
  session.sync('A', true);
  session.sync('A', true);
  session.sync('A', false);
  session.sync('A', false);
  session.sync('A', true);
  session.sync('B', true);
  session.sync('A', true);
  session.leave();
  session.leave();
  assert.deepEqual(mounts.map(mount => mount.room), ['A', 'A', 'B', 'A']);
  assert.deepEqual(events.filter(([event]) => event === 'stop'), [
    ['stop', 1, false], ['stop', 2, false], ['stop', 3, false], ['stop', 4, false]
  ]);
  assert.equal(events.filter(([event]) => event === 'reset').length, 4);
  assert.deepEqual(events.at(-1), ['detach']);
});

test('1A-1: a failed mount can retry on the next notification', () => {
  const {session, events, mounts, plan} = setup();
  plan.failMount = true;
  session.sync('A', true);
  assert.deepEqual(events.at(-1), ['notice', 'mountFailed']);
  plan.failMount = false;
  session.sync('A', true);
  assert.equal(mounts.length, 1);
  assert.equal(mounts[0].isCurrent(), true);
  assert.equal(events.filter(([event]) => event === 'reset').length, 1);
});

test('1A-2: late and duplicate closes cannot apply or resume another edit', () => {
  const {session, events, mounts} = setup();
  session.sync('A', true);
  session.edit('missing');
  assert.equal(mounts[0].isEditing(), false);
  session.edit('old');
  session.edit('ignored');
  session.sync('B', true);
  session.edit('new');
  const before = events.length;
  mounts[0].edits[0].close({x: 1});
  mounts[0].cancelEdit();
  assert.equal(events.length, before);
  assert.equal(mounts[1].isEditing(), true);
  const face = {x: 2};
  mounts[1].edits[0].close(face);
  mounts[1].edits[0].close(face);
  assert.deepEqual(events.slice(before), [
    ['dispose', 'new'], ['pause', 2, false], ['apply', 'new', face], ['notice', 'editSaved']
  ]);
  assert.deepEqual(events.filter(([event]) => event === 'cancelTouch'), [
    ['cancelTouch', 1, true], ['cancelTouch', 2, true]
  ]);
  assert.equal(events.filter(([event, token]) => event === 'dispose' && token === 'old').length, 1);
  assert.ok(!events.some(([event, generation, paused]) => event === 'pause' && generation === 1 && !paused));
});

test('1A-2: opening failure and synchronous close each release the lock once', () => {
  const {session, events, mounts, plan} = setup();
  session.sync('A', true);
  plan.open = () => { throw new Error('open failed'); };
  session.edit('failed');
  assert.deepEqual(events.slice(-3), [
    ['dispose', 'failed'], ['pause', 1, false], ['notice', 'editFailed']
  ]);
  assert.equal(mounts[0].isEditing(), false);
  plan.open = close => close(null);
  session.edit('closed');
  assert.deepEqual(events.slice(-3), [['open', 'closed'], ['dispose', 'closed'], ['pause', 1, false]]);
  assert.equal(mounts[0].isEditing(), false);
});

test('1A-2: disposal can reenter and start a new edit without resuming or applying the old one', () => {
  const {session, events, mounts, plan} = setup();
  session.sync('A', true);
  session.edit('first');
  plan.dispose = () => session.edit('second');
  mounts[0].edits[0].close({x: 1});
  assert.deepEqual(events.slice(-4), [
    ['cancelTouch', 1, true], ['pause', 1, true], ['notice', 'clear'], ['open', 'second']
  ]);
  assert.equal(mounts[0].isEditing(), true);
  assert.ok(!events.some(([event, , paused]) => event === 'apply' || event === 'pause' && !paused));
});
