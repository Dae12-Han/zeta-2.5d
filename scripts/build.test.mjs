import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,cp,readdir,readFile,writeFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const root=fileURLToPath(new URL('../',import.meta.url));
async function fixture(t){
 const dir=await mkdtemp(path.join(tmpdir(),'zeta-build-catalog-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 for(const name of ['src','extension','scripts','docs','vendor','LICENSES','THIRD_PARTY_NOTICES.md'])await cp(path.join(root,name),path.join(dir,name),{recursive:true});
 const manifest=JSON.parse(await readFile(path.join(dir,'scripts/runtime-assets.json'),'utf8'));
 const save=()=>writeFile(path.join(dir,'scripts/runtime-assets.json'),JSON.stringify(manifest));
 const run=script=>execFileSync(process.execPath,[path.join(dir,'scripts',script)],{cwd:dir,encoding:'utf8',stdio:'pipe'});
 return {dir,manifest,save,run};
}
test('preparation, verification and build consume one asset manifest and exclude unrelated files',async t=>{
 const f=await fixture(t),extra='vendor/mediapipe/catalog-probe.bin',bytes=Buffer.from('asset-catalog-probe');
 const hash=value=>createHash('sha256').update(value).digest('hex');
 await writeFile(path.join(f.dir,extra),bytes);
 await writeFile(path.join(f.dir,'vendor/mediapipe/unlisted.bin'),'must not ship');
 f.manifest.assets.push({path:extra,url:'https://storage.googleapis.com/catalog-probe.bin',bytes:bytes.length,sha256:hash(bytes)});
 await f.save();assert.match(f.run('prepare-assets.mjs'),/Verified vendor\/mediapipe\/catalog-probe.bin/);
 assert.match(f.run('build.mjs'),/로컬 확장 폴더/);
 for(const asset of f.manifest.assets){
  const value=await readFile(path.join(f.dir,'dist/extension',asset.path));
  assert.equal(value.length,asset.bytes);assert.equal(hash(value),asset.sha256);
 }
 await assert.rejects(stat(path.join(f.dir,'dist/extension/vendor/mediapipe/unlisted.bin')),{code:'ENOENT'});
 for(const name of ['manifest.json','src/zeta/official-hover.js','src/character/detect.mjs','LICENSES/MediaPipe-LICENSE.txt','THIRD_PARTY_NOTICES.md'])assert.equal((await stat(path.join(f.dir,'dist/extension',name))).isFile(),true);
 f.manifest.assets.pop();await f.save();f.run('build.mjs');
 await assert.rejects(stat(path.join(f.dir,'dist/extension',extra)),{code:'ENOENT'});
});
test('asset manifest cannot make the builder copy paths outside its vendor directory',async t=>{
 const f=await fixture(t);
 for(const invalid of ['vendor/mediapipe/../../README.md','../outside.bin','vendor/mediapipe-elsewhere/file',null]){
  f.manifest.assets=[{path:invalid}];await f.save();
  assert.throws(()=>f.run('build.mjs'),/Invalid runtime asset path/);
 }
});
test('official build clears stale panel files and preserves the extension identity',async t=>{
 const f=await fixture(t);
 const dir=path.join(f.dir,'dist/extension');
 const original=JSON.parse(await readFile(path.join(f.dir,'extension/manifest.json'),'utf8'));
 await mkdir(path.join(dir,'src/scene'),{recursive:true});
 await writeFile(path.join(dir,'src/scene/panel.html'),'old');
 await writeFile(path.join(dir,'manifest.json'),JSON.stringify({...original,side_panel:{default_path:'src/scene/panel.html'}}));
 f.run('build.mjs');
 const current=JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8'));
 assert.ok(current.key);
 assert.deepEqual(current,original);
 await assert.rejects(stat(path.join(dir,'src/scene')),{code:'ENOENT'});
 assert.match(f.run('check-build.mjs'),/Build paths verified:/);
 await rm(path.join(dir,'src/character/face-geometry.mjs'));
 assert.throws(()=>f.run('check-build.mjs'),/Missing build path.*face-geometry/);
});

test('an incomplete build or an obsolete option leaves the installed files intact',async t=>{
 const f=await fixture(t);
 f.run('build.mjs');
 const file=path.join(f.dir,'dist/extension/manifest.json');
 const before=await readFile(file,'utf8');
 assert.throws(()=>execFileSync(process.execPath,['scripts/build.mjs','dist/extension','--legacy-id'],
  {cwd:f.dir,stdio:'pipe'}),/LEGACY_INSTALLATION/);
 await rm(path.join(f.dir,'src/character/detect.mjs'));
 assert.throws(()=>f.run('build.mjs'),/detect.mjs/);
 assert.equal(await readFile(file,'utf8'),before);
 assert.match(f.run('check-build.mjs'),/Build paths verified:/);
});

test('custom output preserves the old directory and includes only official sources',async t=>{
 const f=await fixture(t);
 const output=path.join(f.dir,'custom');
 const build=()=>execFileSync(process.execPath,['scripts/build.mjs',output],{cwd:f.dir,encoding:'utf8',stdio:'pipe'});
 build();
 await writeFile(path.join(output,'user-notes.txt'),'보존');
 const log=build();
 const backup=log.match(/기존 폴더 보관 위치: (.+)/)[1];
 assert.equal(await readFile(path.join(backup,'user-notes.txt'),'utf8'),'보존');
 assert.deepEqual((await readdir(output)).sort(),['LICENSES','README.md','THIRD_PARTY_NOTICES.md','manifest.json','scripts','src','vendor']);
 assert.deepEqual((await readdir(path.join(output,'src'))).sort(),['character','zeta']);
 assert.deepEqual((await readdir(path.join(output,'src/character'))).sort(),['detect.html','detect.mjs','face-auto.mjs','face-geometry.mjs','official-zones.mjs']);
 assert.deepEqual((await readdir(path.join(output,'src/zeta'))).sort(),[
  'cheek-hand.webp','hair-hand.webp','official-action-session.js','official-calibration-dialog.js','official-calibration-geometry.js',
  'official-calibration-store.js','official-calibration-view.js','official-calibration.js',
  'official-cheek-pointer.js','official-cheek-view.js','official-cheek.js','official-detector-client.js','official-dialogue-history.js',
  'official-draft.js','official-face-resolution.js','official-hair-view.js','official-hair.js','official-hand-cursor-view.js','official-hover-actors.js','official-hover-occlusion.js','official-hover-policy.js','official-hover.js','official-input.js','official-player-dom.js','official-player-session.js','official-player.js',
  'official-reply-highlight-view.js','official-scene.js','official-toggle-layout.js','official-toggle-view.js',
  'official-touch-math.js','official-touch-router.js','official-touch-settings.js','official-touch-surface-layout.js','official-touch-surface.js','open-hand.webp','pinch-hand.webp'
 ]);
});

test('custom output refuses an unrelated non-empty directory',async t=>{
 const f=await fixture(t);
 const original=await readFile(path.join(f.dir,'docs/INSTALLATION.md'),'utf8');
 assert.throws(()=>execFileSync(process.execPath,['scripts/build.mjs','docs'],{cwd:f.dir,stdio:'pipe'}),/Choose an empty folder/);
 assert.equal(await readFile(path.join(f.dir,'docs/INSTALLATION.md'),'utf8'),original);
});
