import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,readFile,writeFile,stat,rm} from 'node:fs/promises';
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
 assert.match(f.run('build.mjs'),/로컬 확장 폴더/);
 for(const asset of f.manifest.assets){
  const value=await readFile(path.join(f.dir,'dist/extension',asset.path));
  assert.equal(value.length,asset.bytes);assert.equal(hash(value),asset.sha256);
 }
 await assert.rejects(stat(path.join(f.dir,'dist/extension/vendor/mediapipe/unlisted.bin')),{code:'ENOENT'});
 for(const name of ['manifest.json','src/touch/gesture-catalog.mjs','docs/USER_GUIDE.html','LICENSES/MediaPipe-LICENSE.txt','THIRD_PARTY_NOTICES.md'])assert.equal((await stat(path.join(f.dir,'dist/extension',name))).isFile(),true);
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
test('normal builds retain one identity across folders; explicit legacy build changes only the key',async t=>{
 const f=await fixture(t),run=(output,...flags)=>execFileSync(process.execPath,[path.join(f.dir,'scripts/build.mjs'),output,...flags],{cwd:f.dir,encoding:'utf8',stdio:'pipe'});
 run('first');run('second');run('legacy','--legacy-id');
 const manifest=async folder=>JSON.parse(await readFile(path.join(f.dir,folder,'manifest.json'),'utf8'));
 const first=await manifest('first'),second=await manifest('second'),legacy=await manifest('legacy');
 assert.ok(first.key);assert.deepEqual(first,second);const expected={...first};delete expected.key;assert.deepEqual(legacy,expected);
 for(const folder of ['first','second','legacy'])for(const file of ['src/app/appearance-backup.mjs','src/character/appearance-backup.mjs'])assert.equal((await stat(path.join(f.dir,folder,file))).isFile(),true);
});
