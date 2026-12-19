import {lstat,mkdir,mkdtemp,readFile,readdir,rename,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

export const root=fileURLToPath(new URL('../',import.meta.url));

// Chrome uses the absolute path as the identity of older keyless installs.
// Build beside that path so a missing input cannot destroy a working install.
export async function publishExtension(destination,build){
 const output=path.resolve(destination);
 if(output===path.resolve(root) || root.startsWith(output+path.sep) || output===path.parse(output).root){
  throw new Error('Build output cannot contain the source root');
 }
 if(output===path.join(root,'extension'))throw new Error('Cannot replace the source manifest directory');
 const standard=['dist/extension','dist/legacy'].some(dir=>output===path.join(root,dir));
 const existing=await lstat(output).catch(error=>{
  if(error.code!=='ENOENT')throw error;
 });
 if(existing && !existing.isDirectory())throw new Error('Expected a directory: '+output);
 const preserve=existing && !standard && (await readdir(output)).length>0;
 if(preserve){
  const previous=await readFile(path.join(output,'manifest.json'),'utf8').catch(error=>{
   if(error.code!=='ENOENT')throw error;
   return '{}';
  });
  const installed=JSON.parse(previous);
  const official=JSON.parse(await readFile(path.join(root,'extension/manifest.json'),'utf8'));
  const legacy=JSON.parse(await readFile(path.join(root,'extension/legacy-manifest.json'),'utf8'));
  const preKey=!installed.key && [official.name,legacy.name].includes(installed.name) &&
   installed.side_panel?.default_path===legacy.side_panel.default_path;
  if(!preKey && (!official.key || installed.key!==official.key)){
   throw new Error('Choose an empty folder or a previous Zeta build: '+output);
  }
 }
 await mkdir(path.dirname(output),{recursive:true});
 const staging=await mkdtemp(output+'.build-');
 const previous=staging+'.previous';
 try{
  await build(staging);
  if(existing)await rename(output,previous);
  try{
   await rename(staging,output);
  }catch(error){
   if(existing)await rename(previous,output);
   throw error;
  }
  if(preserve)console.log('기존 폴더 보관 위치: '+previous);
  else if(existing)await rm(previous,{recursive:true,force:true});
 }finally{
  await rm(staging,{recursive:true,force:true});
 }
 console.log('로컬 확장 폴더: '+output);
}
