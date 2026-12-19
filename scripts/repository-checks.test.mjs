import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import {checkLinks,checkVersions,docsOnly} from './repository-checks.mjs';

test('both lockfile versions must match the package and extension',()=>{
 const pkg={version:'1.2.3'},older={version:'1.2.2'};
 const lock={...pkg,packages:{'':pkg}};
 checkVersions(pkg,pkg,lock);
 for(const args of [[older,pkg,lock],[pkg,older,lock],[pkg,pkg,{...lock,...older}],
  [pkg,pkg,{...pkg,packages:{'':older}}],[pkg,pkg,pkg]]){
  assert.throws(()=>checkVersions(...args),/Version mismatch/);
 }
});

test('only known documentation outside the extension skips Chromium',()=>{
 assert.equal(docsOnly(['README.md','docs/a.md','docs/USER_GUIDE.html','docs/images/demo.jpg']),true);
 for(const file of ['src/zeta/player.js','docs/INSTALLATION.md','THIRD_PARTY_NOTICES.md',
  'docs/new.js','.github/workflows/ci.yml','package.json','extension/manifest.json']){
  assert.equal(docsOnly(['docs/a.md',file]),false,file);
 }
 assert.equal(docsOnly([]),false);
});

test('local Markdown links resolve relative paths, heading fragments and explicit IDs',()=>{
 const files={
  'docs/a.md':'## 한글 제목\n## 한글 제목\n<a id="manual"></a>',
  'docs/guide.html':'<section id="start">',
  'docs/demo image.png':''
 };
 function verify(source){
  const tree={...files,'README.md':source};
  checkLinks(new Set(Object.keys(tree)),name=>tree[name]);
 }
 verify('[a](docs/a.md#한글-제목-1) [b](docs/a.md#manual) [c](docs/guide.html#start) ![](docs/demo%20image.png)');
 verify('[external](https://example.org) `[sample](missing)`');
 assert.throws(()=>verify('[a](docs/a.md#missing)'),/missing anchor/);
 assert.throws(()=>verify('[a](docs/guide.html#install)'),/missing anchor/);
 assert.throws(()=>verify('![lost](docs/missing.jpg)'),/missing path/);
});

test('embedded HTML checks links and images and distinguishes anchors from metadata',()=>{
 const verify=source=>checkLinks(new Set(['README.md','guide.html']),file=>file==='README.md'?source:
  '<meta name="description"><!-- <p id="fake"> --><a name="legacy"></a><section id=start></section>');
 verify('<a href="guide.html#legacy">guide</a> [start](guide.html#start)');
 verify('`<img src="missing.jpg">`');
 assert.throws(()=>verify('<img src="missing.jpg">'),/missing path/);
 assert.throws(()=>verify('See <a href="missing.md">here</a>'),/missing path/);
 for(const id of ['description','fake'])assert.throws(()=>verify('[guide](guide.html#'+id+')'),/missing anchor/);
});

test('a push with no parent runs full checks, then only a docs-only push skips Chromium',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'zeta-ci-'));
 t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',['-c','user.name=CI','-c','user.email=ci@example.invalid',
  '-c','commit.gpgsign=false',...args],{cwd,encoding:'utf8'}).trim();
 const event=join(cwd,'event.json');
 const script=fileURLToPath(new URL('./check-repo.mjs',import.meta.url));
 function run(before){
  writeFileSync(event,JSON.stringify({before}));
  return execFileSync(process.execPath,[script,'--docs-only'],{cwd,encoding:'utf8',
   env:{...process.env,GITHUB_EVENT_NAME:'push',GITHUB_EVENT_PATH:event}}).trim();
 }
 git('init','-q');
 git('commit','-qm','root','--allow-empty');
 const root=git('rev-parse','HEAD');
 assert.equal(run('0'.repeat(40)),'docs_only=false');
 writeFileSync(join(cwd,'README.md'),'# Guide');
 git('add','README.md');
 git('commit','-qm','docs');
 assert.equal(run(root),'docs_only=true');
 assert.equal(run('0'.repeat(40)),'docs_only=false');
});
