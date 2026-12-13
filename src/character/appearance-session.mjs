// Appearance resources are opaque to the use case; browser persistence/presentation are injected.
import {IMAGE_LIMITS} from './image-safety.mjs';
export function appearanceKey(character){
 return character?.url&&character?.name?JSON.stringify([character.url,character.name]):null;
}
export function validateAppearance(value){
 if(value?.kind==='sample')return;
 if(value?.kind!=='files'||!value.base)throw new Error('기본 이미지를 먼저 골라 주세요.');
 for(const file of [value.base,value.joy].filter(Boolean)){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('PNG·JPEG·WebP 이미지를 골라 주세요.');
  if(!(file.size>0&&file.size<=IMAGE_LIMITS.bytes))throw new Error('이미지는 한 장당 10MB 이하로 골라 주세요.');
 }
}
export class AppearanceSession{
 constructor({store,present,report}){Object.assign(this,{store,present,report});this.key=null;this.revision=0;}
 invalidate(){this.revision++;this.key=null;}
 async bind(key){
  this.key=key;const own=++this.revision,current=()=>own===this.revision;
  let value=null,failed=false;
  try{if(key)value=(await this.store.get(key))??null;}catch{failed=true;}
  if(!current())return false;
  let shown=false;
  try{if(value)validateAppearance(value);shown=await this.present(value,current);}
  catch{if(current())this.report('저장한 이미지를 읽지 못했어요. 다른 이미지를 등록해 주세요.');return false;}
  if(current())this.report(failed?'저장한 이미지를 읽지 못해 기본 외형을 표시해요.':value?(shown?'저장한 장면 이미지를 불러왔어요.':'저장 이미지를 적용하지 못했어요. 다른 이미지를 등록해 주세요.'):'장면 이미지를 등록하면 이 캐릭터에 저장해요.');
  return shown;
 }
 async apply(value){
  try{validateAppearance(value);}catch(error){this.report(error.message);return false;}
  const own=++this.revision,key=this.key,current=()=>own===this.revision;
  let shown;
  try{shown=await this.present(value,current);}catch{if(current())this.report('이미지를 적용하지 못했어요. 다른 파일로 다시 시도해 주세요.');return false;}
  if(!current())return false;
  if(!shown){this.report('이미지를 적용하지 못해 저장하지 않았어요. 아래 안내를 확인해 주세요.');return false;}
  if(!key){this.report('현재 화면에 적용했어요. 캐릭터가 연결되면 다시 등록해 저장해 주세요.');return true;}
  try{await this.store.put(key,value);if(current())this.report('이 캐릭터의 장면 이미지로 저장했어요. 다시 열어도 유지돼요.');}
  catch{if(current())this.report('현재 화면에 적용했지만 저장하지 못했어요. 장면을 닫으면 다시 등록해야 해요.');}
  return true;
 }
 async reset(){
  const own=++this.revision,key=this.key,current=()=>own===this.revision;
  try{if(key)await this.store.delete(key);}
  catch{if(current())this.report('저장 이미지를 지우지 못했어요. 다시 시도해 주세요.');return false;}
  if(!current())return false;
  await this.present(null,current);
  if(current())this.report('등록 이미지를 지웠어요. 제타 프로필 사진을 사용해요.');
  return true;
 }
}
