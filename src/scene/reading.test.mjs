import test from 'node:test';
import assert from 'node:assert/strict';
import {TextReveal,mergeReadingWindows,sentReplyParts} from './reading.mjs';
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

test('a short paragraph just beyond the narrow panel target stays on one page',async()=>{
 const {paginateBeats}=await import('./reading.mjs');
 const text='두 사람은 옅은 안개가 낀 공원을 나란히 걸었다. 나무 사이로 바람이 지나간 뒤, 고개를 들어 서로의 얼굴을 바라보았다. 저 멀리 가로등이 하나씩 켜지기 시작했다.';
 assert.equal(Array.from(text).length,91);
 assert.deepEqual(paginateBeats([{id:'action',kind:'narration',text}],84).map(page=>page.text),[text]);
});

test('long paragraphs prefer sentence endings to the nearest interword space',async()=>{
 const {paginateBeats}=await import('./reading.mjs');
 const text='첫 번째 가로등이 켜지자 두 사람은 공원 가장자리에서 잠시 발걸음을 멈추었다. 이어서 천천히 길을 건너고 나무 뒤편의 작은 벤치에 가만히 앉았다가, 난간 아래로 흘러가는 물을 넘겨다보며 가방에서 꺼낸 봉투를 열고 편지의 첫 줄을 천천히 읽었다. 멀리서 마지막 버스가 지나갔다.';
 const pages=paginateBeats([{id:'long',text}],84);
 assert.ok(pages.length>1);
 assert.equal(pages.map(page=>page.text).join(''),text);
 assert.ok(pages.every(page=>page.text.trimEnd().endsWith('.')));
});

test('an unusually long sentence still wraps between words without losing the original text',async()=>{
 const {paginateBeats}=await import('./reading.mjs');
 const text='🌙 푸른 하늘을 바라보며 '.repeat(24).trimEnd()+'.';
 const pages=paginateBeats([{id:'long-sentence',text}],84);
 assert.ok(pages.length>1);
 assert.equal(pages.map(page=>page.text).join(''),text);
 assert.ok(pages.slice(0,-1).every(page=>page.text.endsWith(' ')&&Array.from(page.text).length<=84));
});

test('opening a wider scene resumes the same text offset after repagination',async()=>{
 const {paginateBeats,Timeline}=await import('./reading.mjs');
 const source={id:'scene',messageId:'m',kind:'speech',text:'같은 장면을 다른 폭에서도 이어 읽어요. '.repeat(24)};
 const narrow=new Timeline();
 narrow.update(paginateBeats([source],84));
 narrow.step(3);
 const position=narrow.position;
 const wide=new Timeline();
 wide.update(paginateBeats([source],170));
 wide.resume(position);
 assert.equal(wide.position.sourceId,position.sourceId);
 assert.ok(wide.position.offset<=position.offset);
 assert.ok(wide.position.offset+Array.from(wide.current.text).length>position.offset);
 const current=wide.current.id;
 wide.resume({sourceId:'other-room',offset:0});
 assert.equal(wide.current.id,current);
});

test('pages fit the measured text area and preserve every character',async()=>{
 const {paginateBeats}=await import('./reading.mjs');
 const text='연회장 한쪽에서 🙂 인사를 건넸다.\n기둥 뒤에는 조용한 빈자리가 있었다.';
 const fits=(_,part)=>Array.from(part).length<=12;
 const pages=paginateBeats([{id:'fitted',kind:'narration',text}],170,fits);
 assert.ok(pages.length>1);
 assert.ok(pages.every(page=>fits(page,page.text)));
 assert.equal(pages.map(page=>page.text).join(''),text);
 for(let i=1;i<pages.length;i++)assert.equal(pages[i].sourceOffset,pages[i-1].sourceOffset+Array.from(pages[i-1].text).length);
});


test('a longer latest window keeps an older reading position within the retention limit',()=>{
 const earlier={id:'earlier',text:'이전 대사'};
 const shared={id:'shared',text:'현재 답변 앞 대사'};
 const replaced={id:'replaced',text:'교체된 답변'};
 const incoming=[shared,...Array.from({length:119},(_,index)=>({id:'new-'+index,text:'새 대사'}))];
 const merged=mergeReadingWindows([earlier,shared,replaced],incoming,{sourceId:earlier.id},{atLatest:true});
 assert.deepEqual(merged,[earlier,...incoming.slice(0,119)]);
});
