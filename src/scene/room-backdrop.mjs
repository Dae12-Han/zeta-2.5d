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
  this.save(cache);
 }

 save(cache){
  try{this.storage().setItem(cacheKey,JSON.stringify([...cache].slice(-roomLimit)));}
  catch{}
 }

 async select(room,source,{provisional=false,rejected=null}={}){
  if(room!==this.room){
   this.room=room;
   this.request=null;
   this.rejected=null;
   this.show(null);
  }
  if(!room)return;
  if(rejected)this.rejected=rejected;
  else if(source&&!provisional&&source===this.rejected)this.rejected=null;

  const cache=this.cached();
  if(this.rejected&&cache.get(room)===this.rejected){
   cache.delete(room);
   this.save(cache);
  }
  if(this.rejected&&this.request?.url===this.rejected){
   this.request=null;
   this.show(null);
  }

  const saved=cache.get(room);
  const candidate=source===this.rejected?null:source;
  // Keep a saved backdrop ahead of an unconfirmed candidate.
  const preferred=provisional?saved||candidate:candidate;
  const url=preferred||this.request?.url||saved;
  if(typeof url!=='string'||!url)return;

  const existing=this.request?.url===url?this.request:null;
  const confirmed=url===saved||(!provisional&&url===candidate)||existing?.confirmed===true;
  if(existing&&this.now()<existing.retryAt){
   if(confirmed&&!existing.confirmed){
    existing.confirmed=true;
    if(existing.loaded)this.remember(room,url);
   }
   return;
  }
  const request={url,confirmed,loaded:false,retryAt:Infinity};
  this.request=request;
  this.show(null);
  try{
   const image=await this.load(url);
   if(request!==this.request)return;
   this.show(image);
   request.loaded=true;
   if(request.confirmed)this.remember(room,url);
  }catch{
   if(request===this.request)request.retryAt=this.now()+RETRY_DELAY_MS;
  }
 }
}
