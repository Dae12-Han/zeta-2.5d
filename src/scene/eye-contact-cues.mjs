const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function eyeContactCue({text='',actor='',target='',players=[],participants=[]}={}){
 if(!target||!text||/["“”‘’「」\n?？]/u.test(text)||/(?:않|못|아니|척|듯|처럼|겠|려|다면|으면|라고|다고|다는|했던|어제|기억|회상|한때|예전에)/u.test(text))return null;
 const known=[...new Set([target,...players,...participants].filter(Boolean))],names=[target];
 if(/^[가-힣]{3}$/.test(target)&&!known.some(n=>n!==target&&n.endsWith(target.slice(1))))names.push(target.slice(1));
 const named=new RegExp('^(?:'+names.map(escape).join('|')+')(?:은|는|이|가)\\s+','u');
 let body=text.trim();
 if(named.test(body))body=body.replace(named,'');
 else if(actor===target)body=body.replace(/^(?:그는|그녀는|그가|그녀가)\s+/u,'');
 else return null;
 const recipient='(?:'+['당신','너','그대',...players.filter(n=>n&&n!==target)].map(escape).join('|')+')';
 const manner='(?:(?:말없이|가만히|조용히|똑바로|잠시|지그시)\\s+)*';
 const eyes=recipient+'의\\s*눈을\\s+'+manner+'(?:바라봤다|바라보았다|바라본다|응시했다|응시한다)';
 const meeting=recipient+'(?:과|와)\\s+눈을\\s+맞(?:췄다|추었다|춘다)';
 return new RegExp('^'+manner+'(?:'+eyes+'|'+meeting+')[.!。！]$','u').test(body)?{kind:'eye-contact'}:null;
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
