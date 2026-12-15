import {appearanceKey} from '../character/appearance-session.mjs';

export function readingCharacter(beat,avatars){
 const name=beat?.actor||beat?.speaker;
 if(!name)return null;
 if(beat.avatar)return {name,url:beat.avatar};
 const matches=avatars.filter(avatar=>avatar.name===name);
 return matches.length===1?matches[0]:null;
}

export class ReadingPortrait{
 constructor({load,loadIllustration,show}){Object.assign(this,{load,loadIllustration,show,request:null});}
 async select({room='',character=null,illustration=null,mode=illustration?'illustration':'background',pageId=''}={}){
  const key=JSON.stringify([room,mode,illustration?.imageUrl||appearanceKey(character)]);
  const previous=this.request;
  if(previous?.key===key&&(!previous.failed||previous.pageId===pageId))return;
  const request={key,pageId,failed:false};this.request=request;
  if(illustration)this.show(mode,character,null,'loading');
  else this.show(mode,character);
  if(!character&&!illustration)return;
  try{
   const image=illustration?await this.loadIllustration(illustration.imageUrl):await this.load(character);
   if(illustration)image.alt=illustration.imageAlt;
   if(this.request===request)this.show(mode,character,image);
  }catch{
   request.failed=true;
   if(illustration&&this.request===request)this.show(mode,character,null,'error');
  }
 }
}
