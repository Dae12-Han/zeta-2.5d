// Reading policy. Time is supplied by the presentation adapter, never read here.
const MAX_RETAINED_BEATS=120;
const MAX_RETAINED_TEXT=30000;

export function mergeReadingWindows(previous,incoming,position){
 if(!previous.length||!position)return incoming;
 const visibleMessages=new Set(incoming.map(beat=>beat.messageId||beat.id));
 const isVisible=beat=>visibleMessages.has(beat.messageId||beat.id);
 const first=previous.findIndex(isVisible);
 if(first<0)return previous;

 const last=previous.findLastIndex(isVisible);
 const combined=[...previous.slice(0,first),...incoming,...previous.slice(last+1)];
 const hasPosition=story=>story.some(beat=>beat.id===position.sourceId);

 if(combined.length<=MAX_RETAINED_BEATS&&
    combined.reduce((size,beat)=>size+(beat.text?.length||0),0)<=MAX_RETAINED_TEXT&&
    hasPosition(combined))return combined;

 return hasPosition(incoming)?incoming:previous;
}
export class Timeline {
 constructor(){this.reset();}
 reset(){this.beats=[];this.index=0;this.hasShownOpening=false;}
 update(beats,{fromBeginning=false}={}){
  const previous=this.current?.id;this.beats=Array.isArray(beats)?beats:[];
  if(fromBeginning&&!this.hasShownOpening&&this.beats.length){
   this.hasShownOpening=true;
   this.index=0;
   return this.current;
  }
  const found=this.beats.findIndex(b=>b.id===previous);
  if(found>=0)this.index=found;
  else if(fromBeginning)this.index=0;
  else{const latest=[...this.beats].reverse().find(b=>b.kind!=='user')?.messageId||this.beats.at(-1)?.messageId;this.index=Math.max(0,this.beats.findIndex(b=>b.messageId===latest));}
  return this.current;
 }
 step(delta){this.index=Math.max(0,Math.min(this.beats.length-1,this.index+delta));return this.current;}
 get current(){return this.beats[this.index]||null;}
 get position(){
  const beat=this.current;
  return beat?{sourceId:beat.sourceId||beat.id,offset:beat.sourceOffset||0}:null;
 }
 resume(position){
  if(!position)return;
  const found=this.beats.findLastIndex(beat=>
   (beat.sourceId||beat.id)===position.sourceId&&(beat.sourceOffset||0)<=position.offset);
  if(found>=0)this.index=found;
 }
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

const sentences=new Intl.Segmenter('ko',{granularity:'sentence'});

function sentenceEnds(text){
 const ends=new Set();
 let offset=0;
 for(const {segment} of sentences.segment(text)){
  offset+=Array.from(segment).length;
  ends.add(offset);
 }
 return ends;
}

function pageEnd(chars,offset,targetSize,maxSize,ends){
 const target=offset+targetSize;
 const limit=Math.min(chars.length,offset+maxSize);
 for(let i=offset,breaks=0;i<limit;i++){
  if(chars[i]==='\n'&&++breaks===3)return i+1;
 }
 if(limit===chars.length)return limit;

 // Give a nearby sentence ending a little room past the preferred page length.
 for(let end=target;end<=limit;end++)if(ends.has(end))return end;
 for(let end=target-1;end>offset;end--)if(ends.has(end))return end;
 for(let end=target;end>offset+targetSize*.6;end--)if(/\s/u.test(chars[end-1]))return end;
 return target;
}

function fittedEnd(beat,chars,offset,end,fits){
 if(!fits||fits(beat,chars.slice(offset,end).join('')))return end;
 let lo=offset+1,hi=end-1;
 while(lo<hi){
  const middle=Math.ceil((lo+hi)/2);
  if(fits(beat,chars.slice(offset,middle).join('')))lo=middle;
  else hi=middle-1;
 }
 for(let split=lo;split>offset+(lo-offset)*.75;split--){
  if(/\s/u.test(chars[split-1])&&chars.slice(offset,split).join('').trim())return split;
 }
 return lo;
}

// Split without rewriting, dropping whitespace, or splitting a Unicode code point.
export function paginateBeats(beats,limit=170,fits){
 const size=Math.max(24,Math.floor(limit));
 const maxSize=size+Math.floor(size/4);
 return (Array.isArray(beats)?beats:[]).flatMap(beat=>{
  if(typeof beat.text!=='string')return [beat];
  const chars=Array.from(beat.text),pages=[];
  const ends=chars.length>maxSize?sentenceEnds(beat.text):new Set();
  let offset=0;
  while(offset<chars.length){
   const end=fittedEnd(beat,chars,offset,pageEnd(chars,offset,size,maxSize,ends),fits);
   pages.push({...beat,id:pages.length?`${beat.id}/page:${pages.length}`:beat.id,text:chars.slice(offset,end).join(''),sourceId:beat.id,sourceOffset:offset});offset=end;
  }
  return pages.length?pages:[beat];
 });
}
