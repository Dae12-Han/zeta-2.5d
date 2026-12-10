import {mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]||path.join(root,'dist/extension'));
if(output===path.resolve(root)||root.startsWith(output.endsWith(path.sep)?output:output+path.sep))throw new Error('Build output cannot contain the source root');
if(output===path.resolve(root,'dist/extension'))await rm(output,{recursive:true,force:true});
const files=[
  "extension/background.js",
  "extension/overlay.js",
  "extension/reading.mjs",
  "extension/narration.mjs",
  "src/character/portrait-layout.mjs",
  "src/character/image-metrics.mjs",
  "src/character/portrait-view.mjs",
  "src/character/expression-pack.mjs",
  "src/touch/expression-touch.mjs",
  "extension/story.js",
  "extension/composer.js",
  "extension/content.js",
  "extension/link.mjs",
  "extension/novel.mjs",
  "extension/panel.html",
  "extension/panel.mjs",
  "extension/panel.css",
  "extension/scene.css",
  "extension/assets/evening-room.png",
  "src/touch/engine.js",
  "src/touch/renderer.js",
  "images/base.webp",
  "images/joy.webp",
  "src/character/face-auto.mjs",
  "src/character/face-geometry.mjs",
  "src/touch/gesture-view.html",
  "src/touch/gestures.mjs",
  "src/touch/gesture-math.mjs",
  "src/touch/gesture-renderer.mjs",
  "src/touch/gestures.css",
  "src/touch/interaction-profiles.mjs",
  "src/touch/palm-lean.mjs",
  "auto-check/vision_bundle.mjs",
  "auto-check/face_landmarker.task",
  "auto-check/wasm/vision_wasm_internal.js",
  "auto-check/wasm/vision_wasm_internal.wasm",
  "auto-check/wasm/vision_wasm_nosimd_internal.js",
  "auto-check/wasm/vision_wasm_nosimd_internal.wasm",
  "auto-check/dependencies.json",
  "LICENSES/MediaPipe-LICENSE.txt",
  "THIRD_PARTY_NOTICES.md",
  "scripts/runtime-assets.json",
  "single-image-check/interaction-references.md",
  "docs/EXPLICIT_NARRATION_VALIDATION.md"
];
await mkdir(output,{recursive:true});
for(const relative of files){await mkdir(path.dirname(path.join(output,relative)),{recursive:true});await copyFile(path.join(root,relative),path.join(output,relative));}
await copyFile(path.join(root,'extension/manifest.json'),path.join(output,'manifest.json'));
const usage=await readFile(path.join(root,"extension/README.md"),'utf8');
await writeFile(path.join(output,'README.md'),usage.replace(/\]\(\.\.\//g,']('));
console.log('로컬 확장 폴더: '+output);
