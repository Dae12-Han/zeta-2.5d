// Only for historical regression tests and exporting old appearance data.
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {root} from './extension-output.mjs';

const sources=[
  "src/app/background.js",
  "src/app/scene-modes.mjs",
  "src/app/appearance-backup.mjs",
  "src/scene/overlay.js",
  "src/scene/reading.mjs",
  "src/scene/reading-portrait.mjs",
  "src/scene/room-backdrop.mjs",
  "src/scene/narration.mjs",
  "src/scene/eye-contact-cues.mjs",
  "src/scene/eye-contact-session.mjs",
  "src/scene/eye-contact-view.mjs",
  "src/scene/scene-mode-session.mjs",
  "src/scene/scene-mode-view.mjs",
  "src/character/portrait-layout.mjs",
  "src/character/image-metrics.mjs",
  "src/character/portrait-view.mjs",
  "src/character/expression-pack.mjs",
  "src/character/appearance-session.mjs",
  "src/character/appearance-store.mjs",
  "src/character/appearance-backup.mjs",
  "src/character/image-safety.mjs",
  "src/character/image-loader.mjs",
  "src/touch/expression-touch.mjs",
  "src/zeta/story.js",
  "src/zeta/draft-policy.js",
  "src/zeta/draft-policy.mjs",
  "src/zeta/composer.js",
  "src/app/content.js",
  "src/zeta/link.mjs",
  "src/scene/novel.mjs",
  "src/scene/panel.html",
  "src/app/panel.mjs",
  "src/scene/panel.css",
  "src/scene/scene.css",
  "assets/backgrounds/evening-room.png",
  "src/touch/engine.js",
  "src/touch/renderer.js",
  "assets/characters/base.webp",
  "assets/characters/joy.webp",
  "src/character/face-auto.mjs",
  "src/character/face-geometry.mjs",
  "src/touch/gesture-view.html",
  "src/touch/gestures.mjs",
  "src/touch/gesture-math.mjs",
  "src/touch/gesture-renderer.mjs",
  "src/touch/gestures.css",
  "src/touch/interaction-profiles.mjs",
  "src/touch/gesture-catalog.mjs",
  "src/touch/palm-lean.mjs",
  "vendor/mediapipe/dependencies.json",
  "LICENSES/MediaPipe-LICENSE.txt",
  "THIRD_PARTY_NOTICES.md",
  "scripts/runtime-assets.json",
  "docs/INSTALLATION.md",
  "docs/LEGACY_INSTALLATION.md"
];
export async function buildLegacy(output,{preKey}){
 const files=[...sources];
 const {assets}=JSON.parse(await readFile(new URL('./runtime-assets.json',import.meta.url),'utf8'));
 for(const asset of assets){
  const relative=asset.path,target=typeof relative==='string'?path.resolve(root,relative):'';
  if(!relative?.startsWith('vendor/mediapipe/')||!target.startsWith(path.join(root,'vendor/mediapipe')+path.sep))throw new Error('Invalid runtime asset path');
  files.push(relative);
 }
 for(const relative of files){
  const target=path.join(output,relative);
  await mkdir(path.dirname(target),{recursive:true});
  try{
   await copyFile(path.join(root,relative),target);
  }catch(error){
   if(error.code==='ENOENT' && relative.startsWith('vendor/mediapipe/')){
    throw new Error('백업 빌드에 필요한 파일이 없습니다. npm run assets 실행 후 다시 시도하세요.',{cause:error});
   }
   throw error;
  }
 }
 const manifest=JSON.parse(await readFile(path.join(root,'extension/legacy-manifest.json'),'utf8'));
 // One-time migration: rebuild in the SAME pre-key installation folder, export, then use the normal build.
 if(!preKey){
  manifest.key=JSON.parse(await readFile(path.join(root,'extension/manifest.json'),'utf8')).key;
 }
 await writeFile(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 const usage=await readFile(path.join(root,"docs/LEGACY_INSTALLATION.md"),'utf8');
 await writeFile(path.join(output,'README.md'),usage.replace('](INSTALLATION.md)','](docs/INSTALLATION.md)'));
}
