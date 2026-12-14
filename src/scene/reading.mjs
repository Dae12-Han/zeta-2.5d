// Reading policy. Time is supplied by the presentation adapter, never read here.
export class Timeline {
 constructor(){this.reset();}
 reset(){this.beats=[];this.index=0;}
 update(beats){
  const previous=this.current?.id;this.beats=Array.isArray(beats)?beats:[];
  const found=this.beats.findIndex(b=>b.id===previous);
  if(found>=0)this.index=found;
  else{const latest=[...this.beats].reverse().find(b=>b.kind!=='user')?.messageId||this.beats.at(-1)?.messageId;this.index=Math.max(0,this.beats.findIndex(b=>b.messageId===latest));}
  return this.current;
 }
 step(delta){this.index=Math.max(0,Math.min(this.beats.length-1,this.index+delta));return this.current;}
 get current(){return this.beats[this.index]||null;}
}
export class TextReveal {
 constructor(speed=38){this.speed=speed;this.id=null;this.text='';this.visible=0;this.started=0;this.offset=0;}
 set(id,text,now){
  if(this.id!==id){this.id=id;this.visible=0;this.offset=0;this.started=now;}
  this.text=text;this.visible=Math.min(this.visible,Array.from(text).length);
 }
 tick(now){
  this.visible=Math.min(Array.from(this.text).length,Math.max(this.visible,this.offset+Math.floor(Math.max(0,now-this.started)*this.speed/1000)));
  return Array.from(this.text).slice(0,this.visible).join('');
 }
 finish(){this.visible=Array.from(this.text).length;return this.text;}
 get complete(){return this.visible>=Array.from(this.text).length;}
}

export function sentReplyParts(text){
 const parts=[];
 let offset=0;
 // The reply preview recognizes Zeta's single-star action markers.
 const actions=/\\.|(?<!\*)\*(?![\s*])((?:\\.|[^*\\\r\n])+?)(?<!\s)\*(?!\*)/gu;
 for(const match of text.matchAll(actions)){
  const [marked,action]=match;
  if(action===undefined)continue;
  if(match.index>offset)parts.push({text:text.slice(offset,match.index)});
  parts.push({text:action,isAction:true});
  offset=match.index+marked.length;
 }
 if(!parts.length)return null;
 if(offset<text.length)parts.push({text:text.slice(offset)});
 return parts;
}

// Split without rewriting, dropping whitespace, or splitting a Unicode code point.
export function paginateBeats(beats,limit=170){
 const size=Math.max(24,Math.floor(limit));
 return (Array.isArray(beats)?beats:[]).flatMap(beat=>{
  if(typeof beat.text!=='string')return [beat];
  const chars=Array.from(beat.text),pages=[];let offset=0;
  while(offset<chars.length){
   let end=Math.min(chars.length,offset+size),breaks=0;
   for(let i=offset;i<end;i++)if(chars[i]==='\n'&&++breaks===3){end=i+1;break;}
   if(end<chars.length){
    for(let i=end;i>offset+size*.6;i--)if(/[\s.!?。！？]/u.test(chars[i-1])){end=i;break;}
   }
   pages.push({...beat,id:pages.length?`${beat.id}/page:${pages.length}`:beat.id,text:chars.slice(offset,end).join(''),sourceId:beat.id,sourceOffset:offset});offset=end;
  }
  return pages.length?pages:[beat];
 });
}
