const input=document.querySelector('textarea'),send=document.querySelector('[aria-label="Send"]');let room=1,count=0,busy=false,unconfirmed=false;
const descriptor=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');let tracked=input.value;
Object.defineProperty(input,'value',{get(){return descriptor.get.call(this);},set(value){descriptor.set.call(this,value);tracked=value;}});
input.addEventListener('input',()=>{if(tracked!==input.value){tracked=input.value;send.disabled=busy||!input.value.trim();}});
send.addEventListener('click',event=>{if(send.disabled)return;if(unconfirmed){event.stopImmediatePropagation();return;}const message=document.createElement('p');message.dataset.userMessage='true';message.textContent=input.value;document.querySelector('#messages').append(message);input.value='';send.disabled=true;document.querySelector('#sent-count').textContent=String(++count);});
document.querySelector('#unconfirmed')?.addEventListener('click',event=>{unconfirmed=!unconfirmed;event.target.setAttribute('aria-pressed',String(unconfirmed));});
document.querySelector('#room').addEventListener('click',()=>{room++;input.value='새 방의 대사';document.querySelector('#room-name').textContent='테스트 방 '+room;send.disabled=false;});
document.querySelector('#busy').addEventListener('click',()=>{busy=!busy;input.disabled=busy;send.disabled=busy||!input.value.trim();});
const adapter=new ZetaComposer.Composer(document,location,()=>`test-room-${room}`);
window.addEventListener('message',async event=>{
 const frame=document.querySelector('[data-zeta-scene]')?.shadowRoot?.querySelector('iframe')||document.querySelector('iframe');
 if(!frame)return;
 if(event.source!==frame.contentWindow||event.origin!==location.origin||event.data?.channel!=='zeta-touch-fixture')return;
 const request=event.data;let result;
 try{if(!['context','prepare','stage','send','sendChoice','startOpening','selectOpeningProfile','openingProfileDetails','openOpeningProfileEditor'].includes(request.type))throw new Error('unsupported');const context=request.type==='context'?adapter.context():await adapter[request.type](request);result={ok:true,context};}catch(error){result={ok:false,code:error.code,message:error.message};}
 frame.contentWindow.postMessage({channel:'zeta-touch-fixture-response',requestId:request.requestId,result},location.origin);
});
