import {mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]||path.join(root,'dist/extension'));
if(output===path.resolve(root)||root.startsWith(output.endsWith(path.sep)?output:output+path.sep))throw new Error('Build output cannot contain the source root');
if(output===path.resolve(root,'dist/extension'))await rm(output,{recursive:true,force:true});
const files=[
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
  "docs/INTERACTION_REFERENCES.md",
  "docs/EYE_CONTACT_VALIDATION.md",
  "docs/EXPLICIT_NARRATION_VALIDATION.md",
  "docs/INSTALLATION.md",
  "docs/USER_GUIDE.md",
  "docs/USER_GUIDE.html",
  "docs/images/user-guide/scene.jpg",
  "docs/images/user-guide/images.jpg",
  "docs/images/user-guide/opening.jpg",
  "docs/images/user-guide/fullscreen.jpg",
  "docs/images/user-guide/choices.jpg",
  "docs/images/user-guide/eye-contact.jpg",
  "docs/images/user-guide/touch.jpg",
  "docs/images/user-guide/compose.jpg",
  "docs/images/user-guide/chrome-developer.jpg",
  "docs/images/user-guide/chrome-load.jpg",
  "docs/images/user-guide/zeta-room-launch.jpg",
  "docs/images/user-guide/scene-settings.jpg",
  "docs/images/user-guide/zeta-create-plot.jpg",
  "docs/images/user-guide/zeta-image-menu.jpg",
  "docs/images/user-guide/zeta-image-generator.jpg",
  "docs/images/user-guide/zeta-image-download.jpg",
  "docs/images/user-guide/register-image.jpg"
];
const {assets}=JSON.parse(await readFile(new URL('./runtime-assets.json',import.meta.url),'utf8'));
for(const asset of assets){
 const relative=asset.path,target=typeof relative==='string'?path.resolve(root,relative):'';
 if(!relative?.startsWith('vendor/mediapipe/')||!target.startsWith(path.join(root,'vendor/mediapipe')+path.sep))throw new Error('Invalid runtime asset path');
 files.push(relative);
}
await mkdir(output,{recursive:true});
for(const relative of files){await mkdir(path.dirname(path.join(output,relative)),{recursive:true});await copyFile(path.join(root,relative),path.join(output,relative));}
const manifest=JSON.parse(await readFile(path.join(root,'extension/manifest.json'),'utf8'));
// One-time migration: rebuild in the SAME pre-key installation folder, export, then use the normal build.
if(process.argv.includes('--legacy-id'))delete manifest.key;
await writeFile(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
const usage=await readFile(path.join(root,"docs/INSTALLATION.md"),'utf8');
await writeFile(path.join(output,'README.md'),usage.replace(/\]\(\.\.\//g,']('));
console.log('로컬 확장 폴더: '+output);
