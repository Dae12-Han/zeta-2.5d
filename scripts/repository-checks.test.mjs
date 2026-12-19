import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {devNull,tmpdir} from 'node:os';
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

function temporaryRepo(t){
 const cwd=mkdtempSync(join(tmpdir(),'zeta-ci-'));
 t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 // A hook or IDE may export Git paths that override cwd, even for git init.
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
 env.GIT_CONFIG_GLOBAL=devNull;
 env.GIT_CONFIG_NOSYSTEM='1';
 const git=(...args)=>execFileSync('git',['-c','user.name=CI','-c','user.email=ci@example.invalid',
  '-c','commit.gpgsign=false',...args],{cwd,env,encoding:'utf8'}).trim();
 git('init','-q','--template=');
 assert.equal(realpathSync(git('rev-parse','--show-toplevel')),realpathSync(cwd));
 return {cwd,env,git};
}

const script=fileURLToPath(new URL('./check-repo.mjs',import.meta.url));

test('repo checks catch a moved link target before staging the rename',t=>{
 const {cwd,env,git}=temporaryRepo(t);
 const version={version:'1.0.0'};
 mkdirSync(join(cwd,'extension'));
 writeFileSync(join(cwd,'extension/manifest.json'),JSON.stringify(version));
 writeFileSync(join(cwd,'package.json'),JSON.stringify(version));
 writeFileSync(join(cwd,'package-lock.json'),JSON.stringify({...version,packages:{'':version}}));
 writeFileSync(join(cwd,'README.md'),'[input](input.js)');
 writeFileSync(join(cwd,'input.js'),'');
 git('add','.');
 const check=()=>execFileSync(process.execPath,[script],{cwd,env,stdio:'pipe',encoding:'utf8'});
 check();
 renameSync(join(cwd,'input.js'),join(cwd,'renamed.js'));
 assert.throws(check,error=>error.stderr.includes('README.md → input.js (missing path)'));
});

test('a push with no parent runs full checks, then only a docs-only push skips Chromium',t=>{
 const {cwd,env,git}=temporaryRepo(t);
 const event=join(cwd,'event.json');
 function run(before){
  writeFileSync(event,JSON.stringify({before}));
  return execFileSync(process.execPath,[script,'--docs-only'],{cwd,encoding:'utf8',
   env:{...env,GITHUB_EVENT_NAME:'push',GITHUB_EVENT_PATH:event}}).trim();
 }
 git('commit','-qm','root','--allow-empty');
 const root=git('rev-parse','HEAD');
 assert.equal(run('0'.repeat(40)),'docs_only=false');
 writeFileSync(join(cwd,'README.md'),'# Guide');
 git('add','README.md');
 git('commit','-qm','docs');
 assert.equal(run(root),'docs_only=true');
 assert.equal(run('0'.repeat(40)),'docs_only=false');
});

test('a fragment keeps later hashes and image targets must be files',()=>{
 const verify=source=>checkLinks(new Set(['README.md','docs/a.html','docs/demo.png']),
  file=>file==='README.md'?source:'<section id="good"><a id="first#second"></a>');
 verify('[docs](docs/) [section](docs/a.html#first#second) ![](docs/demo.png)');
 assert.throws(()=>verify('[wrong](docs/a.html#good#wrong)'),/missing anchor/);
 assert.throws(()=>verify('[wrong](docs/a.html/)'),/missing path/);
 assert.throws(()=>verify('![](docs/)'),/missing path/);
 assert.throws(()=>verify('<img src="docs">'),/missing path/);
});
