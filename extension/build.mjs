import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),output=path.resolve(process.argv[2]||path.join(root,'../zeta-touch-extension'));
const authored=['background.js','overlay.js','reading.mjs','narration.mjs','portrait-layout.mjs','image-metrics.mjs','portrait-view.mjs','expression-pack.mjs','expression-touch.mjs','story.js','composer.js','content.js','link.mjs','novel.mjs','panel.html','panel.mjs','panel.css','scene.css','assets/evening-room.png'];
const shared=['engine.js','renderer.js','images/base.webp','images/joy.webp','face-auto.mjs','face-geometry.mjs','single-image-check/index.html','single-image-check/gestures.mjs','single-image-check/gesture-math.mjs','single-image-check/gesture-renderer.mjs','single-image-check/gestures.css','single-image-check/interaction-profiles.mjs','single-image-check/palm-lean.mjs','auto-check/vision_bundle.mjs','auto-check/face_landmarker.task','auto-check/wasm/vision_wasm_internal.js','auto-check/wasm/vision_wasm_internal.wasm','auto-check/wasm/vision_wasm_nosimd_internal.js','auto-check/wasm/vision_wasm_nosimd_internal.wasm'];
await mkdir(output,{recursive:true});
for(const relative of [...authored.map(f=>'extension/'+f),...shared]){await mkdir(path.dirname(path.join(output,relative)),{recursive:true});await copyFile(path.join(root,relative),path.join(output,relative));}
await writeFile(path.join(output,'manifest.json'),await readFile(path.join(root,'extension/manifest.json')));
await copyFile(path.join(root,'extension/README.md'),path.join(output,'README.md'));
await copyFile(path.join(root,'auto-check/dependencies.json'),path.join(output,'auto-check/dependencies.json'));
await mkdir(path.join(output,'LICENSES'),{recursive:true});
await copyFile(path.join(root,'LICENSES/MediaPipe-LICENSE.txt'),path.join(output,'LICENSES/MediaPipe-LICENSE.txt'));
await copyFile(path.join(root,'THIRD_PARTY_NOTICES.md'),path.join(output,'THIRD_PARTY_NOTICES.md'));
console.log('로컬 확장 폴더: '+output);
