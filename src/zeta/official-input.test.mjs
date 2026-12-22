import test from 'node:test';
import assert from 'node:assert/strict';
import input from './official-input.js';
import {readFileSync} from 'node:fs';

const {appendAction}=input;
const tap='*볼을 손가락으로 콕 찌른다.*';
const pull='*볼을 살짝 잡아당긴다.*';

test('official drafts append after existing lines, preserving whitespace and line breaks',()=>{
 for(const [before,after] of [
  ['',tap],['오늘', '오늘\n'+tap],['  오늘   \n','  오늘   \n'+tap],
  ['가\r\n나\r\n','가\r\n나\r\n'+tap],['  ','  \n'+tap]
 ])assert.equal(appendAction(before,tap),after);
});
test('only an identical final content line suppresses an action',()=>{
 for(const suffix of ['','\n','\n   \n']){
  assert.equal(appendAction(tap+suffix,tap),tap+suffix);
 }
 for(const middle of [pull,'괜찮아?',tap+' 뒤에 대사']){
  assert.equal(appendAction(tap+'\n'+middle,tap),[tap,middle,tap].join('\n'));
 }
});
test('reject invalid actions and include the separator in the editor limit',()=>{
 for(const action of ['',' ',null,'a\nb']) assert.throws(()=>appendAction('',action),{code:'invalid_action'});
 assert.equal(appendAction('🙂','나',4),'🙂\n나');
 assert.throws(()=>appendAction('🙂','나',3),{code:'too_long'});
 assert.throws(()=>appendAction('',tap,0),{code:'too_long'});
});
test('the input API keeps the draft policy error codes and player notices',()=>{
 assert.throws(()=>appendAction('원문','가\r나'),{
  code:'invalid_action',message:'한 줄의 행동 지문이 필요해요.'
 });
 assert.throws(()=>appendAction('가'.repeat(4999),'나'),{
  code:'too_long',message:'입력 한도를 넘어요. 글을 줄여 주세요.'
 });
 assert.equal(appendAction(tap+'\r\n  ',tap,0),tap+'\r\n  ');
});
test('official input loads in its own frame script without legacy chat handlers',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../../extension/manifest.json',import.meta.url)));
 const entry=manifest.content_scripts.find(script=>script.js.includes('src/zeta/official-player.js'));
 assert.deepEqual(entry.matches,['https://labs.zeta-ai.io/*/vn/*']);
 assert.equal(entry.all_frames,true);
 assert.deepEqual(entry.js,[
  'src/zeta/official-draft.js','src/zeta/official-action-session.js','src/zeta/official-input.js','src/zeta/official-touch-math.js',
  'src/zeta/official-calibration-geometry.js','src/zeta/official-calibration.js',
  'src/zeta/official-calibration-store.js','src/zeta/official-calibration-view.js',
  'src/zeta/official-hover-policy.js','src/zeta/official-face-resolution.js',
  'src/zeta/official-detector-client.js','src/zeta/official-hover-actors.js','src/zeta/official-hover-occlusion.js','src/zeta/official-hand-cursor-view.js','src/zeta/official-hover.js',
  'src/zeta/official-touch-surface-layout.js','src/zeta/official-touch-surface.js',
  'src/zeta/official-cheek.js',
  'src/zeta/official-cheek-view.js','src/zeta/official-hair.js','src/zeta/official-hair-view.js',
  'src/zeta/official-cheek-pointer.js','src/zeta/official-touch-router.js',
  'src/zeta/official-touch-settings.js','src/zeta/official-scene.js','src/zeta/official-dialogue-history.js','src/zeta/official-player-dom.js',
  'src/zeta/official-toggle-layout.js','src/zeta/official-toggle-view.js',
  'src/zeta/official-player-session.js','src/zeta/official-calibration-dialog.js','src/zeta/official-reply-highlight-view.js','src/zeta/official-player.js'
 ]);
 assert.ok(manifest.permissions.includes('storage'));
});
