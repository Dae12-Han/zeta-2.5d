// Domain: explicit physical descriptions only. No DOM, model, clock or network.
const PARTS=new Set(['눈','눈동자','입','입가','입꼬리','고개','얼굴','표정','미소','어깨','목소리','손','손길','몸','머리','시선','입술','말','그것','이것']);
const PRONOUNS=new Set(['그','그녀','자신']);
const BLOCKED=/(?:않|못\s|안\s|아니|말았|척|흉내|상상|기억|회상|어제|작년|지난|예전에|언젠가|었다는|았다는|라고|다고|다면|라면|으면|는다면|었다면|었으면|겠|려고|려다|려던|려면|수\s*(?:있|없)|듯(?:했|하)|것처럼|무표정|미소를\s*거두|웃음을\s*멈)/u;
const PATTERNS=[
 ['smile',/미소(?:를)?\s*(?:(?:살짝|조금|작게|부드럽게|희미하게|환하게)\s*)*(?:지었다|짓는다|지었고|지으며|짓고|띠었다|띤|띠고|달고)|입꼬리(?:가|를)?\s*(?:(?:아주|미세하게|조금|살짝|천천히|희미하게|부드럽게|작게)\s*)*(?:올라갔다|올라간|올라가|올렸다|올린|올리며)|미소가\s*걸려\s*있(?:다|었다)|웃었다|웃는다|웃었고|웃으며|웃으면서|웃고\s*있(?:다|었다)/gu],
 ['eyes-closed',/눈(?:을)?\s*(?:(?:가만히|천천히|살며시|조용히|살짝|꼭|지그시)\s*)*(?:감았다|감는다|감았고|감으며|감고|감은\s*채)/gu],
 ['bow',/고개(?:를)?\s*(?:(?:살짝|조금|천천히|깊이|가만히|조용히)\s*)*(?:숙였다|숙인다|숙였고|숙이며|숙여|숙인\s*채)/gu],
];
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function peopleLookup(target,participants){
 const names=[...new Set([target,...participants].filter(Boolean))],lookup=new Map();
 for(const name of names){
  // A two-syllable shorthand is accepted only when unique among known names.
  for(const alias of [name,...(/^[가-힣]{3}$/.test(name)?[name.slice(1)]:[])]){
   if(lookup.has(alias)&&lookup.get(alias)!==name)lookup.set(alias,null);else if(!lookup.has(alias))lookup.set(alias,name);
  }
 }
 return lookup;
}
function subjects(text,lookup){
 const markers=[];
 for(const [alias,person]of lookup){
  for(const match of text.matchAll(new RegExp(`(^|[\\s,(])(${escape(alias)})(은|는|이|가|의)(?=\\s|[가-힣])`,'gu'))){
   const index=match.index+match[1].length,end=index+match[2].length+match[3].length;
   if(match[3]==='의'&&!/^\s*(?:눈|입꼬리|입가|고개|얼굴|표정)/u.test(text.slice(end)))continue;
   markers.push({index,end,person});
  }
 }
 for(const match of text.matchAll(/([가-힣A-Za-z]{1,16})(은|는|이|가|의)\s+/gu)){
  const word=match[1],end=match.index+word.length+match[2].length;
  if(PARTS.has(word)||markers.some(m=>match.index>=m.index&&end<=m.end))continue;
  if(match[2]==='의'&&!/^\s*(?:눈|입꼬리|입가|고개|얼굴|표정)/u.test(text.slice(end)))continue;
  markers.push({index:match.index,end,person:PRONOUNS.has(word)?'@pronoun':lookup.get(word)||null});
 }
 return markers.sort((a,b)=>a.index-b.index||b.end-a.end);
}
export function parseNarration({text='',actor='',target='',participants=[]}={}){
 if(!text||!target)return [];
 const lookup=peopleLookup(target,participants),cues=[];
 // Keep indices stable while removing quoted speech and its possible commands.
 const masked=text.replace(/“[^”]*(?:”|$)|"[^"]*(?:"|$)|‘[^’]*(?:’|$)|'[^']*(?:'|$)|「[^」]*(?:」|$)/gu,s=>' '.repeat(s.length));
 const markers=subjects(masked,lookup);let owner=actor===target?target:null,markerIndex=0;
 for(const sentence of masked.matchAll(/[^.!?。！？\n]+[.!?。！？\n]+/gu)){
  const start=sentence.index,end=start+sentence[0].length,blocked=BLOCKED.test(sentence[0])||/[?？]/u.test(sentence[0]);
  const matches=PATTERNS.flatMap(([kind,pattern])=>[...sentence[0].matchAll(pattern)].map(m=>({kind,start:start+m.index}))).sort((a,b)=>a.start-b.start);
  for(const cue of matches){
   while(markerIndex<markers.length&&markers[markerIndex].index<cue.start){
    const subject=markers[markerIndex++];
    owner=subject.person==='@pronoun'?(owner===target?target:null):subject.person;
   }
   if(!blocked&&owner===target)cues.push({...cue,end,evidence:text.slice(start,end).trim()});
  }
  while(markerIndex<markers.length&&markers[markerIndex].index<end){
   const subject=markers[markerIndex++];owner=subject.person==='@pronoun'?(owner===target?target:null):subject.person;
  }
 }
 return cues;
}

// Application: a presentation port accepts a cue (true) or reports missing
// assets/busy interaction (false). Retry a rejected cue when capabilities change.
export class NarrationSession{
 constructor({present,clear=()=>{}}){this.present=present;this.clear=clear;this.reset();}
 reset(){this.identity='';this.visit='';this.sourceText='';this.seen=new Set();this.clear();}
 read({roomKey='',target='',participants=[],active=true,beat,source=beat,visibleText=''}={}){
  if(!active||!target||!beat||!source){this.reset();return [];}
  const identity=JSON.stringify([roomKey,target]);
  if(identity!==this.identity){this.reset();this.identity=identity;}
  const visit=JSON.stringify([source.id,beat.sourceOffset||0]);
  if(visit!==this.visit){this.visit=visit;this.sourceText='';this.seen.clear();}
  if(this.sourceText&&!source.text.startsWith(this.sourceText)){this.seen.clear();this.clear();}
  this.sourceText=source.text;
  if(beat.kind!=='narration')return [];
  const offset=beat.sourceOffset||0,characters=Array.from(source.text);
  const prefix=characters.slice(0,offset+Array.from(visibleText).length).join('');
  const pageStart=characters.slice(0,offset).join('').length;
  const cues=parseNarration({text:prefix,actor:source.actor,target,participants}).filter(c=>c.end>pageStart);
  const applied=[];
  for(const cue of cues){
   const key=JSON.stringify([cue.kind,cue.start]);if(this.seen.has(key))continue;
   const event={...cue,sourceId:source.id,target};
   if(this.present(event)){this.seen.add(key);applied.push(event);}
  }
  return applied;
 }
}
