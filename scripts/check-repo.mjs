import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import {checkLinks,checkVersions,docsOnly} from './repository-checks.mjs';

const read=file=>readFileSync(file,'utf8');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).split('\0').filter(Boolean);
if(process.argv[2]==='--docs-only'){
 // Compare the PR merge result to its first parent. For pushes only skip
 // Chromium when that parent is exactly the previous tip (single push).
 const {GITHUB_EVENT_NAME,GITHUB_EVENT_PATH}=process.env;
 let skip=false;
 if(GITHUB_EVENT_NAME==='pull_request'||GITHUB_EVENT_NAME==='push'){
  const event=JSON.parse(read(GITHUB_EVENT_PATH));
  const base=event.pull_request?.base.sha??event.before;
  const parent=git('log','-1','--format=%P')[0].trim().split(' ')[0];
  if(/^[0-9a-f]{40}$/.test(base)&&parent===base){
   skip=docsOnly(git('diff','--no-renames','--name-only','-z',base,'HEAD','--'));
  }
 }
 console.log('docs_only='+skip);
}else{
 const json=file=>JSON.parse(read(file));
 checkVersions(json('extension/manifest.json'),json('package.json'),json('package-lock.json'));
 // The index still lists files moved or deleted before staging.
 const files=git('ls-files','-z').filter(file=>statSync(file,{throwIfNoEntry:false})?.isFile());
 checkLinks(new Set(files),read);
 console.log('Extension versions and local Markdown links verified');
}
