import test from 'node:test';
import assert from 'node:assert/strict';
import {TextReveal,sentReplyParts} from './reading.mjs';
test('sent reply preview leaves unmatched, escaped and double stars as text',()=>{
 for(const text of ['가격은 *입니다.','\\*그대로\\*','**대사**','* 앞뒤가 빈 별표 *']){
  assert.equal(sentReplyParts(text),null);
 }
 assert.deepEqual(sentReplyParts('**문자**\n*손을 흔든다.*'),[
  {text:'**문자**\n'},{text:'손을 흔든다.',isAction:true}
 ]);
});
test('reveal uses supplied time, preserves emoji, and finishes without advancing the story',()=>{
 const r=new TextReveal(10);r.set('one','안녕🙂 반가워',100);assert.equal(r.tick(300),'안녕');assert.equal(r.complete,false);
 assert.equal(r.tick(400),'안녕🙂');assert.equal(r.finish(),'안녕🙂 반가워');assert.equal(r.complete,true);assert.equal(r.id,'one');
});
test('polling the same line does not restart typing; the next line does',()=>{
 const r=new TextReveal(10);r.set('one','1234567890',0);r.tick(500);r.set('one','1234567890',500);assert.equal(r.tick(600),'123456');
 r.set('two','다음',600);assert.equal(r.tick(600),'');assert.equal(r.complete,false);
});
test('stream growth and shorter regeneration stay in range, with no reverse time progress',()=>{
 const r=new TextReveal(10);r.set('one','12345',0);r.tick(1000);r.set('one','1234567890',1000);assert.equal(r.tick(1000),'1234567890');
 r.set('one','12',1200);assert.equal(r.tick(0),'12');assert.equal(r.complete,true);
});
test('a fresh scene opens the latest character response rather than the player instruction',async()=>{
 const {Timeline}=await import('./reading.mjs'),t=new Timeline();
 t.update([{id:'a',messageId:'assistant',kind:'speech'},{id:'b',messageId:'assistant',kind:'narration'},{id:'c',messageId:'user',kind:'user'}]);assert.equal(t.current.id,'a');
 t.step(2);t.update([...t.beats]);assert.equal(t.current.id,'c');
});

test('long pages preserve exact original text, Unicode and reading cursor under polling',async()=>{
 const {paginateBeats,Timeline}=await import('./reading.mjs');
 const source={id:'long',messageId:'m',kind:'speech',text:'🙂 안녕. 긴 원문을 그대로 남겨요.\n'.repeat(30)};
 const pages=paginateBeats([source],84);assert.ok(pages.length>2);
 assert.equal(pages.map(p=>p.text).join(''),source.text);assert.ok(pages.every(p=>Array.from(p.text).length<=84));
 const t=new Timeline();t.update(pages);t.step(2);const id=t.current.id;
 t.update(paginateBeats([{...source,text:source.text+'끝'}],84));assert.equal(t.current.id,id);
 assert.equal(t.current.text,pages[2].text);
 assert.deepEqual(paginateBeats([],84),[]);assert.equal(paginateBeats([{...source,text:''}]).length,1);
});

test('explicit line breaks also bound a page without dropping any line',async()=>{
 const {paginateBeats}=await import('./reading.mjs');const text='한 줄\n'.repeat(40);const pages=paginateBeats([{id:'lines',text}],170);
 assert.ok(pages.length>10);assert.equal(pages.map(p=>p.text).join(''),text);assert.ok(pages.every(p=>(p.text.match(/\n/g)||[]).length<=3));
});
