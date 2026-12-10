export function testAPI(){
 const pending=new Map();
 window.addEventListener('message',event=>{if(event.source!==parent||event.origin!==location.origin||event.data?.channel!=='zeta-touch-fixture-response')return;const resolve=pending.get(event.data.requestId);if(resolve){pending.delete(event.data.requestId);resolve(event.data.result);}});
 return {tabs:{query:async()=>[{id:1,url:'https://zeta-ai.io/ko/rooms/local-fixture'}],sendMessage:async(_,message)=>new Promise(resolve=>{const requestId=crypto.randomUUID();pending.set(requestId,resolve);parent.postMessage({...message,channel:'zeta-touch-fixture',requestId},location.origin);})}};
}
