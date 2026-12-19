import {readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url)),files=[];
const unitOnly = process.argv[2] === '--unit';
// The build integration suite copies the installed MediaPipe assets into temporary projects.
const buildSuite = path.join(root, 'scripts', 'build.test.mjs');
async function collect(directory){
  let entries;
  try{entries=await readdir(directory,{withFileTypes:true});}
  catch(error){if(error.code==='ENOENT')return;throw error;}
  for(const entry of entries){
    const target=path.join(directory,entry.name);
    if (unitOnly && target === buildSuite) continue;
    if(entry.isDirectory())await collect(target);
    else if(/\.test\.(?:mjs|cjs|js)$/.test(entry.name))files.push(target);
  }
}
for(const directory of ['src','extension','scripts'])await collect(path.join(root,directory));
if(!files.length)throw new Error('No product tests found');
const result=spawnSync(process.execPath,['--test',...files.sort()],{stdio:'inherit'});
if(result.error)throw result.error;
process.exitCode=result.status??1;
