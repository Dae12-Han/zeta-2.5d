const cacheKey='zeta-room-backdrops';
const roomLimit=32;
const RETRY_DELAY_MS=5000;

export class RoomBackdrop {
 constructor({load,show,storage,now=()=>performance.now()}){
  Object.assign(this,{load,show,storage,now});
 }

 cached(){
  try{return new Map(JSON.parse(this.storage().getItem(cacheKey)||'[]'));}
  catch{return new Map();}
 }

 remember(room,url){
  const cache=this.cached();
  if(cache.get(room)===url)return;
  cache.delete(room);
  cache.set(room,url);
  try{this.storage().setItem(cacheKey,JSON.stringify([...cache].slice(-roomLimit)));}
  catch{}
 }

 async select(room,source){
  if(room!==this.room){
   this.room=room;
   this.request=null;
   this.show(null);
  }
  if(!room)return;
  const url=source||this.request?.url||this.cached().get(room);
  if(typeof url!=='string'||!url)return;
  if(this.request?.url===url&&this.now()<this.request.retryAt)return;
  const request={url,retryAt:Infinity};
  this.request=request;
  this.show(null);
  try{
   const image=await this.load(url);
   if(request!==this.request)return;
   this.show(image);
   this.remember(room,url);
  }catch{
   if(request===this.request)request.retryAt=this.now()+RETRY_DELAY_MS;
  }
 }
}
