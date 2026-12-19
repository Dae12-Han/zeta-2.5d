import {mkdir,readFile,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {publishExtension,root} from './extension-output.mjs';

const args=process.argv.slice(2);
const destination=args.find(arg=>arg!=='--legacy-id')||path.join(root,'dist/extension');
if(args.includes('--legacy-id')){
 // Keep the original migration command working in the same pre-key folder.
 const {buildLegacy}=await import('./legacy-files.mjs');
 await publishExtension(destination,dir=>buildLegacy(dir,{preKey:true}));
}else{
 const manifest=JSON.parse(await readFile(path.join(root,'extension/manifest.json'),'utf8'));
 const scripts=manifest.content_scripts.flatMap(entry=>entry.js);
 for(const file of scripts){
  if(!/^src\/zeta\/official-[a-z-]+\.js$/.test(file))throw new Error('Unexpected player script: '+file);
 }
 await import('./prepare-assets.mjs');
 const {assets}=JSON.parse(await readFile(path.join(root,'scripts/runtime-assets.json'),'utf8'));
 const runtime=[
  ...assets.map(asset=>asset.path),'scripts/runtime-assets.json','LICENSES/MediaPipe-LICENSE.txt',
  'THIRD_PARTY_NOTICES.md','src/character/detect.html','src/character/detect.mjs',
  'src/character/face-auto.mjs','src/character/face-geometry.mjs','src/character/official-zones.mjs'
 ];
 await publishExtension(destination,async output=>{
  for(const file of [...scripts,...runtime]){
   await mkdir(path.dirname(path.join(output,file)),{recursive:true});
   await copyFile(path.join(root,file),path.join(output,file));
  }
  await copyFile(path.join(root,'docs/INSTALLATION.md'),path.join(output,'README.md'));
  await copyFile(path.join(root,'extension/manifest.json'),path.join(output,'manifest.json'));
 });
}
