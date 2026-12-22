import test from 'node:test';
import assert from 'node:assert/strict';
import scene from './official-scene.js';

const {selectSprite, sameScene} = scene;
const actor = {imageId: Symbol(), url: 'one', name: '가'};
const other = {imageId: Symbol(), url: 'two', name: '나'};

test('a picked non-speaker stays pinned to the same image and source', () => {
  assert.equal(selectSprite([actor, other], '가\n대사', other), other);
  assert.equal(selectSprite([actor], '가', other), undefined);
  assert.equal(selectSprite([{...other, imageId: Symbol()}], '나', other), undefined);
  assert.equal(selectSprite([{...other, url: 'new'}], '나', other), undefined);
  assert.equal(selectSprite([{...other, imageId: undefined}], '나', {...other, imageId: undefined}), undefined);
});

test('automatic selection requires one actor or one exact speaker match', () => {
  assert.equal(selectSprite([actor], ''), actor);
  assert.equal(selectSprite([actor, other], ' 나 \n가'), other);
  assert.equal(selectSprite([actor, other], '다\n가'), null);
  assert.equal(selectSprite([actor, {...other, name: '가'}], '가'), null);
  assert.equal(selectSprite([], '가'), null);
});

test('a scene needs the same room, dialogue, line and sprite identity', () => {
  const start = {key: 'a', dialogueId: Symbol(), line: '대사', sprite: actor};
  assert.equal(sameScene(start, {...start, sprite: {...actor}}), true);
  assert.equal(sameScene(start, null), false);
  for (const change of [{key: 'b'}, {dialogueId: Symbol()}, {line: '다른 대사'}]) {
    assert.equal(sameScene(start, {...start, ...change}), false);
  }
  for (const change of [{imageId: Symbol()}, {url: 'b'}, {name: '나'}]) {
    assert.equal(sameScene(start, {...start, sprite: {...actor, ...change}}), false);
  }
});
