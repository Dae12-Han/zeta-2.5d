import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import commonJS from './draft-policy.js';
import {mergeAction} from './draft-policy.mjs';
import composer from './composer.js';

const read=relative=>readFileSync(new URL(relative,import.meta.url),'utf8');
function classic() {
  const context=vm.createContext({});
  vm.runInContext(read('./draft-policy.js'),context);
  vm.runInContext(read('./composer.js'),context);
  return context;
}
test('ES module, CommonJS and classic composer expose the single draft policy',()=>{
  assert.equal(mergeAction,commonJS.mergeAction);assert.equal(composer.mergeAction,mergeAction);
  const context=classic();assert.equal(context.ZetaComposer.mergeAction,context.ZetaDraftPolicy.mergeAction);
});
test('all loader modes preserve complete-line deduplication, whitespace, CRLF and native length limits',()=>{
  const context=classic();
  for(const merge of [mergeAction,context.ZetaComposer.mergeAction]) {
    for(const [draft,action,expected]of [
      ['  안녕\n천천히 말해.  ','*볼 받치기*','*볼 받치기*\n  안녕\n천천히 말해.  '],
      ['*볼 받치기*\r\n대사','*볼 받치기*','*볼 받치기*\r\n대사'],
      ['*볼 받치기* 뒤에 다른 글','*볼 받치기*','*볼 받치기*\n*볼 받치기* 뒤에 다른 글'],
      ['','*행동*','*행동*']
    ])assert.equal(merge(draft,action),expected);
    assert.equal(merge('가','나',3),'나\n가');
    assert.throws(()=>merge('가','나',2),{code:'too_long'});
    assert.equal(merge('🙂','*행동*',7),'*행동*\n🙂');
    assert.throws(()=>merge('🙂','*행동*',6),{code:'too_long'});
    for(const [draft,action]of [[null,'행동'],['대사',''],['대사','  '],['대사',null]])
      assert.throws(()=>merge(draft,action),{code:'invalid_action'});
  }
});
test('legacy manifest and both demo entry points load policy before classic composer',()=>{
  const manifest=JSON.parse(read('../../extension/legacy-manifest.json'));
  const rooms=manifest.content_scripts.filter(entry=>entry.js.includes('src/app/content.js'));
  assert.equal(rooms.length,1);
  for(const entry of rooms) {
    const policy=entry.js.indexOf('src/zeta/draft-policy.js'),composer=entry.js.indexOf('src/zeta/composer.js');
    assert.ok(policy>=0&&policy<composer);assert.ok(composer<entry.js.indexOf('src/app/content.js'));
  }
  for(const name of ['fixture','novel-demo']) {
    const scripts=[...read('../../demos/'+name+'.html').matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match=>match[1]);
    const policy=scripts.indexOf('../src/zeta/draft-policy.js'),composer=scripts.indexOf('../src/zeta/composer.js');
    assert.ok(policy>=0&&policy<composer);
  }
  const context=vm.createContext({});
  assert.throws(()=>vm.runInContext(read('./composer.js'),context),/mergeAction/,'missing classic policy is detected, not silently replaced by duplicated logic');
});
