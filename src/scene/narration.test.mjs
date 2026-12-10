import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNarration,NarrationSession} from './narration.mjs';
const kinds=(text,options={})=>parseNarration({text,target:'함유찬',participants:['또또','민지'],...options}).map(c=>c.kind);
test('explicit actions, row attribution and unique shorthand identify the target',()=>{
 assert.deepEqual(kinds('함유찬의 입꼬리가 아주 미세하게 올라갔다.'),['smile']);
 assert.deepEqual(kinds('입꼬리가 살짝 올라갔다.',{actor:'함유찬'}),['smile']);
 assert.deepEqual(kinds('유찬은 눈을 천천히 감았다. 고개를 살짝 숙였다.'),['eyes-closed','bow']);
 assert.deepEqual(kinds('쿠로세 슈가 부드러운 미소를 띤 채 고개를 숙였다.',{target:'쿠로세 슈'}),['smile','bow']);
 assert.deepEqual(kinds('아린은 지그시 눈을 감았다.',{target:'아린'}),['eyes-closed']);
 assert.deepEqual(kinds('아린은 눈을 지그시 감았다.',{target:'아린'}),['eyes-closed']);
});
test('other people override the row actor; object mentions do not transfer agency',()=>{
 assert.deepEqual(kinds('민지가 웃었다.',{actor:'함유찬'}),[]);
 assert.deepEqual(kinds('민지의 입꼬리가 올라갔다.',{actor:'함유찬'}),[]);
 assert.deepEqual(kinds('유찬은 민지를 바라보며 웃었다.'),['smile']);
 assert.deepEqual(kinds('민지가 웃었다. 그는 눈을 감았다.',{actor:'함유찬'}),[]);
 assert.deepEqual(kinds('민지가 웃었다. 함유찬은 눈을 감았다.'),['eyes-closed']);
 assert.deepEqual(kinds('유찬은 웃었다.',{participants:['김유찬']}),[]);
});
test('unknown attribution, dialogue and unfinished streaming text do not produce actions',()=>{
 for(const text of ['입꼬리가 올라갔다.','그는 웃었다.','황태자가 미소를 지었다.','함유찬은 웃었다','“함유찬은 웃었다.”라고 쓰여 있었다.','“함유찬은 웃었다.','그는 "눈을 감았다."라는 문장을 읽었다.'])assert.deepEqual(kinds(text),[],text);
 assert.deepEqual(kinds('그는 눈을 감았다.',{actor:'함유찬'}),['eyes-closed']);
});
test('negation, hypotheticals, reported/past descriptions and acting remain unchanged',()=>{
 for(const text of ['함유찬은 웃지 않았다.','함유찬은 눈을 감지 않고 서 있었다.','함유찬은 고개를 숙이려다가 멈췄다.','함유찬이 웃었다면 좋을 텐데.','어제 함유찬은 웃었다.','함유찬이 웃었다는 이야기를 들었다.','함유찬은 웃는 척하며 눈을 감았다.','함유찬은 미소를 지으려고 했다.','함유찬이 웃었다?'])assert.deepEqual(kinds(text),[],text);
});
test('a clearly described lingering smile is supported without accepting quotes, negation or another person',()=>{
 const options={target:'하루',participants:['봄']};
 assert.deepEqual(kinds('하루의 입가에 부드러운 미소가 걸려 있었다.',options),['smile']);
 assert.deepEqual(kinds('입가에 미소가 걸려 있다.',{...options,actor:'하루'}),['smile']);
 for(const text of ['봄의 입가에 미소가 걸려 있었다.','하루의 입가에 미소가 걸려 있지 않았다.','하루의 입가에 미소가 걸려 있었다면 좋았을 텐데.','하루의 입가에 미소가 걸려 있었다는 이야기를 들었다.','“하루의 입가에 미소가 걸려 있었다.”','입가에 미소가 걸려 있었다.','하루의 입가에 미소가 걸려 있었다'])assert.deepEqual(kinds(text,options),[],text);
});
const source={id:'s',messageId:'m',kind:'narration',actor:'함유찬',text:'그는 눈을 감았다. 고개를 숙였다.'};
function harness(){
 const calls=[];let ready=true,clears=0;
 const session=new NarrationSession({present:c=>{if(!ready)return false;calls.push(c);return true;},clear:()=>clears++});
 const read=(overrides={})=>session.read({roomKey:'room',target:'함유찬',participants:['민지'],beat:source,source,visibleText:source.text,...overrides});
 return {session,calls,read,setReady:v=>ready=v,get clears(){return clears}};
}
test('only visible complete sentences play; polling and streaming appends do not replay them',()=>{
 const h=harness();h.read({visibleText:'그는 눈을 감았다'});assert.equal(h.calls.length,0);
 h.read({visibleText:'그는 눈을 감았다.'});assert.deepEqual(h.calls.map(c=>c.kind),['eyes-closed']);
 h.read({visibleText:'그는 눈을 감았다.'});assert.equal(h.calls.length,1);
 h.read();assert.deepEqual(h.calls.map(c=>c.kind),['eyes-closed','bow']);
 h.read();assert.equal(h.calls.length,2);
 h.read({source:{...source,text:source.text+'\n'}});assert.equal(h.calls.length,2);
});
test('page offsets use Unicode characters and preserve prior subject without replaying earlier sentences',()=>{
 const h=harness(),full={...source,text:'🙂 함유찬은 눈을 감았다. 고개를 숙였다.'};
 const offset=Array.from('🙂 함유찬은 눈을 감았다. ').length;
 h.read({source:full,beat:{...full,id:'s/page:1',sourceOffset:offset},visibleText:'고개를 숙였다.'});
 assert.deepEqual(h.calls.map(c=>c.kind),['bow']);
});
test('room, selected target, replaced response and disabled setting invalidate old effects',()=>{
 const h=harness();h.read();const count=h.calls.length;
 h.read({active:false});assert.ok(h.clears>=2);h.read();assert.equal(h.calls.length,count+2);
 h.read({target:'민지'});assert.equal(h.calls.length,count+2);
 const replacement={...source,text:'그는 입꼬리가 올라갔다.'};h.read({source:replacement,beat:replacement});assert.equal(h.calls.at(-1).kind,'smile');
 const before=h.clears;h.read({roomKey:'new'});assert.ok(h.clears>before);
 h.read({beat:{...source,kind:'user'}});assert.equal(h.calls.at(-1).kind,'bow');
});
test('missing assets/busy input are retried; explicit re-entry can replay a reading passage',()=>{
 const h=harness();h.setReady(false);h.read();assert.equal(h.calls.length,0);
 h.setReady(true);h.read();assert.equal(h.calls.length,2);
 h.read({beat:{...source,id:'other'},source:{...source,id:'other',kind:'speech'},visibleText:''});
 h.read();assert.equal(h.calls.length,4);
});
