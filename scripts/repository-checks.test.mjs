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
