import {mkdir,readFile,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {publishExtension,root} from './extension-output.mjs';

const args=process.argv.slice(2);
if(args.length>1||args[0]?.startsWith('--')){
 throw new Error('Usage: node scripts/build.mjs [output-directory]. 이전 외형 백업은 docs/LEGACY_INSTALLATION.md를 참고하세요.');
}
const destination=args[0]||path.join(root,'dist/extension');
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
 'src/character/face-auto.mjs','src/character/face-geometry.mjs','src/character/official-zones.mjs',
 'src/zeta/open-hand.webp','src/zeta/hair-hand.webp','src/zeta/cheek-hand.webp','src/zeta/pinch-hand.webp'
];
await publishExtension(destination,async output=>{
 for(const file of [...scripts,...runtime]){
  await mkdir(path.dirname(path.join(output,file)),{recursive:true});
  await copyFile(path.join(root,file),path.join(output,file));
 }
 await copyFile(path.join(root,'docs/INSTALLATION.md'),path.join(output,'README.md'));
 await copyFile(path.join(root,'extension/manifest.json'),path.join(output,'manifest.json'));
});
