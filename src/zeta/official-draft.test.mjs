import test from 'node:test';
import assert from 'node:assert/strict';
import draft from './official-draft.js';

const {composeDraft} = draft;
const tap = '*볼을 손가락으로 콕 찌른다.*';

test('only blank lines are skipped when comparing the last content line', () => {
  const duplicate = '대사\r\n' + tap + '\r\n \t\r\n';
  assert.deepEqual(composeDraft(duplicate, tap, 0), {text: duplicate});
  for (const original of [tap + ' ', ' ' + tap, tap + '\n대사']) {
    assert.deepEqual(composeDraft(original, tap), {text: original + '\n' + tap});
  }
});

test('the default limit counts the separator and UTF-16 code units', () => {
  const original = '가'.repeat(4997);
  assert.deepEqual(composeDraft(original, '🙂'), {text: original + '\n🙂'});
  assert.deepEqual(composeDraft(original + '가', '🙂'), {error: 'too_long'});
  assert.deepEqual(composeDraft('가\r\n', '나', 4), {text: '가\r\n나'});
  assert.deepEqual(composeDraft('', '나', 0), {error: 'too_long'});
});

test('invalid actions are rejected before checking the length limit', () => {
  for (const action of [undefined, null, 42, '', ' \t', '가\n나', '가\r나', '가\r\n나']) {
    assert.deepEqual(composeDraft('원문', action, 0), {error: 'invalid_action'});
  }
});

test('only supported gesture IDs select a fixed action', () => {
  assert.equal(draft.actionText('M2'), '*머리를 부드럽게 쓰다듬는다.*');
  assert.equal(draft.actionText('M9'), tap);
  assert.equal(draft.actionText('M10'), '*볼을 살짝 잡아당긴다.*');
  for (const id of ['M1', 'constructor', '__proto__', ['M2'], null]) {
    assert.equal(draft.actionText(id), null);
  }
});

test('named actions stay on one line and deduplicate by the complete sentence', () => {
  const hair = draft.actionText('M2', ' 하 루 ');
  assert.equal(hair, '*하 루의 머리를 부드럽게 쓰다듬는다.*');
  assert.equal(draft.actionText('M9', '봄'), '*봄의 볼을 손가락으로 콕 찌른다.*');
  assert.equal(draft.actionText('M10', '봄'), '*봄의 볼을 살짝 잡아당긴다.*');
  assert.equal(draft.actionText('unknown', '봄'), null);
  for (const name of [null, '', '  ', 'A*B', 'A\nB', '\tA', 'A\n', 'A\u2028B', 'A\u202eB']) {
    assert.equal(draft.actionText('M9', name), tap);
  }
  assert.deepEqual(composeDraft(hair, hair), {text: hair});
  const next = draft.actionText('M2', '봄');
  assert.deepEqual(composeDraft(hair, next), {text: hair + '\n' + next});
  assert.deepEqual(composeDraft(hair, next, hair.length + next.length), {error: 'too_long'});
});
