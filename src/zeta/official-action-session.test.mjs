import assert from 'node:assert/strict';
import {test} from 'node:test';
import actionSession from './official-action-session.js';
import draft from './official-draft.js';

const {createActionSession} = actionSession;
const {actionText} = draft;

function setup() {
  const notices = [];
  const writes = [];
  const state = {current: true, scene: true, editor: 'same'};
  const session = createActionSession({
    isCurrent: () => state.current,
    notify: (...notice) => notices.push(notice)
  });

  function makeInput(overrides) {
    const watch = {count: 0, invalidate: null, current: true};
    const input = {
      targeted: true,
      hasEditor: true,
      hasVisibleEditor: true,
      sameScene: () => state.scene,
      editorState: () => state.editor,
      watch(invalidate) {
        watch.invalidate = () => {
          watch.current = false;
          invalidate();
        };
        return {valid: () => watch.current, cancel: () => { watch.count++; }};
      },
      async stage(text, currentScene) {
        assert.equal(currentScene(), true);
        writes.push(text);
        return {changed: true};
      },
      ...overrides
    };
    return {input, watch};
  }
  return {session, makeInput, notices, writes, state};
}

test('1B: one staged write even if commit is called again before confirmation', async () => {
  const {session, makeInput, writes} = setup();
  let confirm;
  let finishes = 0;
  const {input, watch} = makeInput({
    stage(text, currentScene) {
      assert.equal(currentScene(), true);
      writes.push(text);
      return new Promise(resolve => { confirm = resolve; });
    }
  });
  const action = session.begin(input, null, () => { finishes++; });
  const pending = action.commit(actionText('M2'));
  assert.equal(await action.commit(actionText('M9')), false);
  confirm({changed: true});
  assert.equal(await pending, true);
  assert.equal(await action.commit(actionText('M10')), false);
  assert.deepEqual(writes, [actionText('M2')]);
  assert.equal(watch.count, 1);
  assert.equal(finishes, 1);
});

test('1B: cancelling or changing scene, editor or generation prevents a stale write', async () => {
  for (const change of ['cancel', 'scene', 'reportedScene', 'editor', 'missingEditor', 'generation']) {
    const {session, makeInput, writes, state} = setup();
    const {input, watch} = makeInput();
    let finishes = 0;
    const action = session.begin(input, null, () => { finishes++; });
    if (change === 'cancel') action.cancel();
    if (change === 'scene') state.scene = false;
    if (change === 'reportedScene') watch.invalidate();
    if (change === 'editor') state.editor = 'changed';
    if (change === 'missingEditor') state.editor = 'missing';
    if (change === 'generation') state.current = false;
    assert.equal(action.valid(), false, change);
    // Even the original scene and editor returning cannot revive the press.
    Object.assign(state, {scene: true, editor: 'same', current: true});
    assert.equal(await action.commit(actionText('M9')), false, change);
    assert.equal(watch.count, 1, change);
    assert.equal(finishes, 1, change);
    assert.deepEqual(writes, [], change);
  }
});

test('1B: a deferred press supersedes a pending confirmation and its error notice', async () => {
  const {session, makeInput, notices, writes} = setup();
  let reject;
  let stillCurrent;
  const {input, watch} = makeInput({
    stage(text, current) {
      writes.push(text);
      stillCurrent = current;
      return new Promise((_, fail) => { reject = fail; });
    }
  });
  const pending = session.begin(input).commit(actionText('M9'));
  const next = makeInput({composing: true, focused: true});
  assert.deepEqual(session.begin(next.input), {deferred: true});
  assert.equal(stillCurrent(), false);
  reject(new Error('late confirmation'));
  assert.equal(await pending, false);
  assert.equal(watch.count, 1);
  assert.equal(next.watch.invalidate, null);
  assert.deepEqual(notices, [['clear'], ['composing']]);
  assert.deepEqual(writes, [actionText('M9')]);
});

test('1B: a failed or duplicate write completes without replay and the next press works', async () => {
  const {session, makeInput, notices, writes} = setup();
  const failure = makeInput({stage: async () => { throw Object.assign(new Error('입력 실패'), {code:'draft_changed'}); }});
  assert.equal(await session.begin(failure.input).commit(actionText('M2')), false);
  assert.deepEqual(notices.at(-1), ['writeFailed', '입력 실패']);
  const duplicate = makeInput({stage: async () => ({changed: false})});
  assert.equal(await session.begin(duplicate.input).commit(actionText('M9')), false);
  const next = makeInput();
  assert.equal(await session.begin(next.input).commit(actionText('M10')), true);
  assert.deepEqual(writes, [actionText('M10')]);
  assert.equal(failure.watch.count, 1);
  assert.equal(duplicate.watch.count, 1);
  assert.equal(next.watch.count, 1);
});

test('1B: preview and unknown action IDs never stage a write', async () => {
  const {session, makeInput, state, writes} = setup();
  const preview = session.begin(makeInput({hasEditor: false, hasVisibleEditor: false}).input);
  assert.equal(preview.preview, true);
  state.editor = 'changed';
  assert.equal(await preview.commit(actionText('M9')), false);
  state.editor = 'same';
  assert.equal(await session.begin(makeInput().input).commit(actionText('constructor')), false);
  assert.deepEqual(writes, []);
});
