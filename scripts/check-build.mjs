import {readFile,stat,readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]||path.join(root,'dist/extension'));
const manifest=JSON.parse(await readFile(path.join(output,'manifest.json'),'utf8'));
const checked=new Set();
async function check(value,from='',{directory=false,development=false}={}){
  if(/^(?:https?:|data:|blob:|node:|#)/.test(value))return;
  const plain=value.split(/[?#]/)[0],file=path.resolve(output,from,plain);
  if(development&&['demos/test-transport.mjs','demos/test-transport.mjs'].some(p=>file===path.join(output,p)))return;
  if(file!==output&&!file.startsWith(output+path.sep))throw new Error('Path escapes build: '+value);
  const info=await stat(file).catch(()=>null);
  if(!info||(!directory&&!info.isFile()))throw new Error('Missing build path: '+path.relative(output,file));
  checked.add(file);
}
for(const value of manifest.content_scripts.flatMap(entry=>entry.js))await check(value);
for(const entry of manifest.web_accessible_resources??[])for(const resource of entry.resources)await check(resource);
if(manifest.background)await check(manifest.background.service_worker);
if(manifest.side_panel)await check(manifest.side_panel.default_path);
async function walk(dir){for(const item of await readdir(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())await walk(file);else await inspect(file);}}
async function inspect(file){
  const relative=path.relative(output,file),from=path.dirname(relative);
  if(relative.startsWith('vendor'+path.sep)||relative.startsWith('auto-check'+path.sep))return;
  const text=await readFile(file,'utf8');
  if(/\.html$/.test(file)){
    for(const m of text.matchAll(/(?:src|href)=["']([^"']+)["']/g))await check(m[1],from);
  }else if(/\.css$/.test(file)){
    for(const m of text.matchAll(/url\(["']?([^)'"\s]+)["']?\)/g))await check(m[1],from);
  }else if(/\.(?:m?js|cjs)$/.test(file)){
    for(const m of text.matchAll(/(?:from\s*|import\s*\(?|require\()(["'])(\.[^"']+)\1/g))await check(m[2],from,{development:/if\(isFixture\)/.test(text)});
    for(const m of text.matchAll(/new URL\((["'])(\.[^"']+)\1\s*,\s*import.meta.url\)/g))await check(m[2],from,{directory:true});
    for(const m of text.matchAll(/fetch\((["'])(\.[^"']+)\1/g))await check(m[2],from);
    for(const m of text.matchAll(/loadPortrait\((["'])(\.[^"']+)\1(?:,(["'])(\.[^"']+)\3)?/g)){await check(m[2],from);if(m[4])await check(m[4],from);}
    for(const m of text.matchAll(/\.getURL\((["'])([^"']+)\1/g))await check(m[2]);
  }
}
await walk(output);
console.log('Build paths verified: '+checked.size);
