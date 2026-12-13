// Conservative, explicit distance descriptions. No inferred affection or consent.
const escape=s=>s.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&');
const blocked=/(?:않|못|아니|말았|척|듯|처럼|겠|려|다면|으면|라고|다고|다는|했던|어제|기억|회상|한때|예전에)/u;
export function distanceCue({text='',actor='',target='',players=[],participants=[]}={}){
 if(!target||!text||/["“”‘’「」]/u.test(text))return null;
 // Restrict v1 to a single complete action. Mixed clauses and later outcomes
 // are deliberately not treated as an unresolved invitation.
 const sentences=text.trim().match(/[^.!?。！？\n]+[.!?。！？]/gu)||[];
 if(sentences.length!==1||sentences[0].trim()!==text.trim()||blocked.test(text)||/[?？]/u.test(text))return null;
 const known=[...new Set([target,...participants,...players].filter(Boolean))];
 for(const name of known)if(name!==target&&new RegExp(escape(name)+'(?:은|는|이|가)\\s','u').test(text))return null;
 const aliases=[target];
 if(/^[가-힣]{3}$/.test(target)&&!known.some(n=>n!==target&&n.endsWith(target.slice(1))))aliases.push(target.slice(1));
 const named=new RegExp('^(?:'+aliases.map(escape).join('|')+')(?:은|는|이|가)\\s+','u');
 let body=text.trim();
 if(named.test(body))body=body.replace(named,'');
 else if(actor===target)body=body.replace(/^(?:그는|그녀는|그가|그녀가)\s+/u,'');
 else return null;
 const recipients=['당신','너','네','그대',...players.filter(n=>n&&n!==target)];
 const pattern='^(?:'+recipients.map(escape).join('|')+')(?:에게|\\s*쪽으로|을\\s*향해|를\\s*향해)\\s+(?:(?:한\\s*발|한\\s*걸음|조금|천천히|살짝|더)\\s+)*(?:다가왔다|다가온다|다가갔다|다가간다)[.!。！]$';
 return new RegExp(pattern,'u').test(body)?{kind:'approach',baseline:.45}:null;
}
export const distanceActions={near:'*한 발 다가가 거리를 좁힌다.*',far:'*한 발 물러나 거리를 둔다.*'};
const DISTANCE_CONFIRM_OFFSET=.5;
export function classifyDistanceOffset(offset){
 return offset>=DISTANCE_CONFIRM_OFFSET?'near':offset<=-DISTANCE_CONFIRM_OFFSET?'far':'neutral';
}
export function distanceAction(offset){return distanceActions[classifyDistanceOffset(offset)]||'';}
export function distanceTransform(level){
 const bounded=Math.max(-1,Math.min(1,level));return {level:bounded,scale:1+bounded*.12};
}
export function distancePreview(baseline,offset){
 return distanceTransform(baseline+Math.max(-1,Math.min(1,offset))*.8);
}
export function dragDistance(startY,currentY,height){return Math.max(-1,Math.min(1,(startY-currentY)/Math.max(48,height*.35)));}
