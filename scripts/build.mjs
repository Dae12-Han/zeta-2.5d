import {mkdir,readFile,copyFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]||path.join(root,'dist/extension'));
if(output===path.resolve(root)||root.startsWith(output+path.sep)||output===path.parse(output).root){
 throw new Error('Build output cannot contain the source root');
}
const manifest=JSON.parse(await readFile(path.join(root,'extension/manifest.json'),'utf8'));
const scripts=manifest.content_scripts.flatMap(entry=>entry.js);
for(const file of scripts){
 if(!/^src\/zeta\/official-[a-z-]+\.js$/.test(file))throw new Error('Unexpected player script: '+file);
}
// An upgrade in the standard output folder must remove retired panel files.
if(output===path.join(root,'dist/extension'))await rm(output,{recursive:true,force:true});
await mkdir(path.join(output,'src/zeta'),{recursive:true});
for(const file of scripts)await copyFile(path.join(root,file),path.join(output,file));
await copyFile(path.join(root,'docs/INSTALLATION.md'),path.join(output,'README.md'));
await copyFile(path.join(root,'extension/manifest.json'),path.join(output,'manifest.json'));
console.log('로컬 확장 폴더: '+output);
