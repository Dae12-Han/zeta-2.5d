import test from 'node:test';
import assert from 'node:assert/strict';
import api from './story.js';
import {Timeline} from '../scene/reading.mjs';
const {runs,readStory}=api;
const text=value=>({nodeType:3,textContent:value});
const node=(tagName,...childNodes)=>({nodeType:1,tagName,childNodes});
test('mixed narration, speech, breaks and literal markup retain their original order',()=>{
 assert.deepEqual(runs(node('P',node('EM',text('손을 잡는다.')),text('괜찮아?'),node('BR'),text('<script>그대로</script>'),node('EM',text('웃는다.')))),[
  {kind:'narration',text:'손을 잡는다.'},{kind:'speech',text:'괜찮아?\n<script>그대로</script>'},{kind:'narration',text:'웃는다.'}
 ]);
 assert.deepEqual(runs(node('BUTTON',text('메뉴'))),[]);
});
const beat=(id,messageId,text=id)=>({id,messageId,text});
test('opening starts at the latest response, updates preserve the reading position',()=>{
 const t=new Timeline();t.update([beat('a','old'),beat('b','new'),beat('c','new')]);assert.equal(t.current.id,'b');
 t.step(1);t.update([beat('a','old'),beat('b','new'),beat('c','new','스트리밍 갱신'),beat('d','later')]);
 assert.equal(t.current.text,'스트리밍 갱신');t.step(1);assert.equal(t.current.id,'d');t.step(99);assert.equal(t.current.id,'d');
});
test('deleted responses, room reset and empty state do not leave a stale cursor',()=>{
 const t=new Timeline();t.update([beat('a','one')]);t.update([beat('b','two'),beat('c','two')]);assert.equal(t.current.id,'b');
 t.reset();assert.equal(t.current,null);t.step(-1);t.update([]);assert.equal(t.current,null);
});
test('DOM rows preserve separate speakers, narration and user messages, excluding controls',()=>{
 const makeChat=(name,children,user=false)=>{
  const img={getAttribute:key=>key==='alt'?name:'https://image.zeta-ai.io/profile-image/example.png'};
  const row={parentElement:null,querySelector:()=>img};
  const chat={...node('DIV',...children),children,closest:()=>user?{}:null,parentElement:row};
  return {chat,row};
 };
 const a=makeChat('하루',[node('P',node('EM',text('창가에 앉았다.')),text('안녕.'))]);
 const b=makeChat('봄',[node('P',text('나도 왔어.'))]);
 const c=makeChat('나',[text('반가워.')],true);
 const message={id:'message-one',querySelectorAll:()=>[a.chat,b.chat,c.chat]};
 for(const r of[a,b,c])r.row.parentElement=message;
 const doc={querySelector:()=>({querySelectorAll:()=>[message]})};
 const result=readStory(doc);assert.deepEqual(result.map(b=>[b.kind,b.speaker,b.text]),[['narration','','창가에 앉았다.'],['speech','하루','안녕.'],['speech','봄','나도 왔어.'],['user','나','반가워.']]);
 assert.equal(new Set(result.map(b=>b.id)).size,4);
 assert.deepEqual(result.map(b=>b.actor),['하루','하루','봄','']);
 assert.deepEqual(readStory({querySelector:()=>null}),[]);
});
test('DOM extraction bounds the amount of conversation returned',()=>{
 const paragraph=node('P',text('긴'.repeat(31000))),chat={...node('DIV',paragraph),children:[paragraph],closest:()=>null};
 const row={querySelector:()=>null},message={id:'message-long',querySelectorAll:()=>[chat]};chat.parentElement=row;row.parentElement=message;
 const result=readStory({querySelector:()=>({querySelectorAll:()=>[message]})});assert.equal(result.length,1);assert.equal(result[0].text.length,30000);
 const recentChat={...node('DIV',node('P',text('최신 답변'))),closest:()=>null};
 const recentRow={querySelector:()=>null},recent={id:'message-recent',querySelectorAll:()=>[recentChat]};recentChat.parentElement=recentRow;recentRow.parentElement=recent;
 const bounded=readStory({querySelector:()=>({querySelectorAll:()=>[message,recent]})});
 assert.equal(bounded.at(-1).text,'최신 답변');assert.equal(bounded.reduce((sum,b)=>sum+b.text.length,0),30000);

});
