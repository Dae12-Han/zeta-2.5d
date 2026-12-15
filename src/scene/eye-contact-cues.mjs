const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const quotes=/“[^”]*(?:”|$)|"[^"]*(?:"|$)|‘[^’]*(?:’|$)|'[^']*(?:'|$)|「[^」]*(?:」|$)/gu;
const blocked=/[”’」\ufffc?？]|(?:않|못|아니|척|듯|처럼|겠|려|다면|으면|라고|다고|다는|했던|어제|기억|회상|한때|예전에)/u;
const recollection=/(?:어제|어젯밤|예전|그날|한때|지난|기억|추억|회상)[^.?!。！？\n]*(?:떠올렸|기억했|회상했|되짚었)/u;
export function eyeContactCue({text='',actor='',target='',players=[],participants=[],pageStart=0,visibleEnd=Infinity}={}){
 if(!target||!text)return null;
 const known=[...new Set([target,...players,...participants].filter(Boolean))],names=[target];
 if(/^[가-힣]{3}$/.test(target)&&!known.some(n=>n!==target&&n.endsWith(target.slice(1))))names.push(target.slice(1));
 const character='(?:'+names.map(escape).join('|')+')';
 const named=new RegExp('^'+character+'(?:은|는|이|가)\\s+','u');
 const otherNames=known.filter(name=>!names.includes(name));
 const otherSubject=otherNames.length?new RegExp('^(?:'+otherNames.map(escape).join('|')+')(?:은|는|이|가)\\s+','u'):null;
 const recipient='(?:'+['당신','너','그대',...players.filter(n=>n&&n!==target)].map(escape).join('|')+')';
 const manner='(?:(?:말없이|가만히|조용히|똑바로|잠시|지그시)\\s+)*';
 const eyes=recipient+'의\\s*눈을\\s+'+manner+'(?:바라봤다|바라보았다|바라본다|응시했다|응시한다)';
 const meeting=recipient+'(?:과|와)\\s+눈을\\s+맞(?:췄다|추었다|춘다)';
 const met='(?:눈|시선)이\\s+'+manner+'마주(?:쳤다|친다)';
 const both=character+'(?:과|와)\\s+'+recipient+'|'+recipient+'(?:과|와)\\s+'+character;
 const direct=new RegExp('^'+manner+'(?:'+eyes+'|'+meeting+')[.!。！]$','u');
 const namedPair=new RegExp('^'+manner+'(?:'+both+')의\\s+'+met+'[.!。！]$','u');
 const twoPeople=new RegExp('^'+manner+'두\\s+사람(?:의\\s+'+met+'|은\\s+눈을\\s+맞(?:췄다|추었다|춘다))[.!。！]$','u');
 const otherCharacters=participants.filter(name=>name&&name!==target&&!players.includes(name)&&!['당신','너','그대'].includes(name));
 const characters=Array.from(text);
 const firstIndex=characters.slice(0,pageStart).join('').length;
 const lastIndex=characters.slice(0,visibleEnd).join('').length;
 const masked=text.replace(quotes,quote=>'\ufffc'.repeat(quote.length));
 let currentActor=actor,recalled=false;
 for(const sentence of masked.matchAll(/[^.!?。！？\n]+[.!?。！？]+/gu)){
  const end=sentence.index+sentence[0].length;
  if(end>lastIndex)break;
  const line=sentence[0].trim();
  const namesTarget=named.test(line);
  if(namesTarget)currentActor=target;
  else if(otherSubject?.test(line))currentActor='';
  if(recollection.test(line))recalled=true;
  if(end<=firstIndex||recalled||blocked.test(line))continue;
  if(namedPair.test(line))return {kind:'eye-contact'};
  const body=namesTarget?line.replace(named,''):currentActor===target?line.replace(/^(?:그는|그녀는|그가|그녀가)\s+/u,''):'';
  if(direct.test(body))return {kind:'eye-contact'};
  if(currentActor===target&&twoPeople.test(line)&&!otherCharacters.some(name=>masked.slice(0,sentence.index).includes(name)))return {kind:'eye-contact'};
 }
 return null;
}
export function classifyEyeOffset(offset){
 const amount=Math.abs(offset);
 return amount>=.55?'away':amount<=.15?'center':'turning';
}
export function eyeContactAction({offset=0,avoided=false}={}){
 const position=classifyEyeOffset(offset);
 if(position==='away')return '*슬쩍 시선을 피한다.*';
 return avoided&&position==='center'?'*잠시 시선을 피했다가 다시 눈을 맞춘다.*':'';
}
export function dragEyeContact(origin,startX,currentX,width){return Math.max(-1,Math.min(1,origin+(currentX-startX)/Math.max(80,width*.32)));}
