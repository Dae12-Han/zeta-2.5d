import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readdir,readFile,writeFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const root=fileURLToPath(new URL('../',import.meta.url));
async function fixture(t){
 const dir=await mkdtemp(path.join(tmpdir(),'zeta-build-catalog-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 for(const name of ['src','extension','scripts','docs','assets','vendor','LICENSES','THIRD_PARTY_NOTICES.md'])await cp(path.join(root,name),path.join(dir,name),{recursive:true});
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
 assert.match(f.run('build-legacy.mjs'),/로컬 확장 폴더/);
 for(const asset of f.manifest.assets){
  const value=await readFile(path.join(f.dir,'dist/legacy',asset.path));
  assert.equal(value.length,asset.bytes);assert.equal(hash(value),asset.sha256);
 }
 await assert.rejects(stat(path.join(f.dir,'dist/legacy/vendor/mediapipe/unlisted.bin')),{code:'ENOENT'});
 for(const name of ['manifest.json','src/touch/gesture-catalog.mjs','docs/LEGACY_INSTALLATION.md','LICENSES/MediaPipe-LICENSE.txt','THIRD_PARTY_NOTICES.md'])assert.equal((await stat(path.join(f.dir,'dist/legacy',name))).isFile(),true);
 f.manifest.assets.pop();await f.save();f.run('build-legacy.mjs');
 await assert.rejects(stat(path.join(f.dir,'dist/legacy',extra)),{code:'ENOENT'});
});
test('asset manifest cannot make the builder copy paths outside its vendor directory',async t=>{
 const f=await fixture(t);
 for(const invalid of ['vendor/mediapipe/../../README.md','../outside.bin','vendor/mediapipe-elsewhere/file',null]){
  f.manifest.assets=[{path:invalid}];await f.save();
  assert.throws(()=>f.run('build-legacy.mjs'),/Invalid runtime asset path/);
 }
});
test('backup builds retain the official identity unless migrating a pre-key installation',async t=>{
 const f=await fixture(t),run=(output,...flags)=>execFileSync(process.execPath,[path.join(f.dir,'scripts/build-legacy.mjs'),output,...flags],{cwd:f.dir,encoding:'utf8',stdio:'pipe'});
 run('first');run('second');run('legacy','--legacy-id');
 const manifest=async folder=>JSON.parse(await readFile(path.join(f.dir,folder,'manifest.json'),'utf8'));
 const first=await manifest('first'),second=await manifest('second'),legacy=await manifest('legacy');
 assert.equal(first.key,JSON.parse(await readFile(path.join(f.dir,'extension/manifest.json'),'utf8')).key);assert.deepEqual(first,second);const expected={...first};delete expected.key;assert.deepEqual(legacy,expected);
 for(const folder of ['first','second','legacy'])for(const file of ['src/app/appearance-backup.mjs','src/character/appearance-backup.mjs'])assert.equal((await stat(path.join(f.dir,folder,file))).isFile(),true);
});

test('official build replaces old panel files without changing the storage identity',async t=>{
 const f=await fixture(t);
 const dir=path.join(f.dir,'dist/extension');
 execFileSync(process.execPath,['scripts/build-legacy.mjs',dir]);
 const readManifest=async()=>JSON.parse(await readFile(path.join(dir,'manifest.json'),'utf8'));
 const previous=await readManifest();
 await stat(path.join(dir,previous.side_panel.default_path));
 f.run('build.mjs');
 const current=await readManifest();
 assert.equal(current.key,previous.key);
 assert.ok(current.key);
 for(const file of [previous.side_panel.default_path,previous.background.service_worker,'src/app/content.js','src/touch']){
  await assert.rejects(stat(path.join(dir,file)),{code:'ENOENT'});
 }
 for(const asset of f.manifest.assets)assert.equal((await stat(path.join(dir,asset.path))).size,asset.bytes);
 assert.match(f.run('check-build.mjs'),/Build paths verified: 11\b/);
});

test('a failed pre-key export leaves the installed official build usable',async t=>{
 const f=await fixture(t);
 f.run('build.mjs');
 const file=path.join(f.dir,'dist/extension/manifest.json');
 const before=await readFile(file,'utf8');
 await rm(path.join(f.dir,f.manifest.assets[0].path));
 assert.throws(()=>execFileSync(process.execPath,['scripts/build-legacy.mjs','dist/extension','--legacy-id'],
  {cwd:f.dir,stdio:'pipe'}),/npm run assets/);
 assert.equal(await readFile(file,'utf8'),before);
 for(const asset of f.manifest.assets)assert.equal((await stat(path.join(path.dirname(file),asset.path))).size,asset.bytes);
 assert.match(f.run('check-build.mjs'),/Build paths verified: 11\b/);
});

test('the original pre-key command exports in place and both restore links resolve',async t=>{
 const f=await fixture(t);
 const output=path.join(f.dir,'custom');
 const build=(...args)=>execFileSync(process.execPath,['scripts/build.mjs',output,...args],{cwd:f.dir,encoding:'utf8',stdio:'pipe'});
 build('--legacy-id');
 const manifest=JSON.parse(await readFile(path.join(output,'manifest.json'),'utf8'));
 assert.ok(!Object.hasOwn(manifest,'key'));
 await stat(path.join(output,manifest.side_panel.default_path));
 for(const name of ['README.md','docs/LEGACY_INSTALLATION.md']){
  const file=path.join(output,name);
  const link=(await readFile(file,'utf8')).match(/\[현재 버전\]\(([^)]+)\)/);
  assert.ok(link);
  assert.match(await readFile(path.resolve(path.dirname(file),link[1]),'utf8'),/공식 비주얼노벨/);
 }
 await writeFile(path.join(output,'user-notes.txt'),'보존');
 const log=build();
 const backup=log.match(/기존 폴더 보관 위치: (.+)/)[1];
 assert.equal(await readFile(path.join(backup,'user-notes.txt'),'utf8'),'보존');
 assert.deepEqual((await readdir(output)).sort(),['LICENSES','README.md','THIRD_PARTY_NOTICES.md','manifest.json','scripts','src','vendor']);
 assert.deepEqual((await readdir(path.join(output,'src'))).sort(),['character','zeta']);
 assert.deepEqual((await readdir(path.join(output,'src/zeta'))).sort(),['official-hover.js','official-input.js','official-player.js']);
});

test('custom output refuses an unrelated non-empty directory',async t=>{
 const f=await fixture(t);
 const original=await readFile(path.join(f.dir,'docs/INSTALLATION.md'),'utf8');
 assert.throws(()=>execFileSync(process.execPath,['scripts/build.mjs','docs'],{cwd:f.dir,stdio:'pipe'}),/Choose an empty folder/);
 assert.equal(await readFile(path.join(f.dir,'docs/INSTALLATION.md'),'utf8'),original);
});
