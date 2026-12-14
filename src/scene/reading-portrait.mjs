import {appearanceKey} from '../character/appearance-session.mjs';

export function readingCharacter(beat,avatars){
 const name=beat?.actor||beat?.speaker;
 if(!name)return null;
 if(beat.avatar)return {name,url:beat.avatar};
 const matches=avatars.filter(avatar=>avatar.name===name);
 return matches.length===1?matches[0]:null;
}

export class ReadingPortrait{
 constructor({load,show}){this.load=load;this.show=show;this.request=null;}
 async select({room='',character=null,mode='background',pageId=''}={}){
  const key=JSON.stringify([room,mode,appearanceKey(character)]);
  const previous=this.request;
  if(previous?.key===key&&(!previous.failed||previous.pageId===pageId))return;
  const request={key,pageId,failed:false};this.request=request;
  this.show(mode,character);
  if(!character)return;
  try{
   const image=await this.load(character);
   if(this.request===request)this.show(mode,character,image);
  }catch{
   request.failed=true;
  }
 }
}
