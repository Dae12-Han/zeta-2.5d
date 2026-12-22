import {mkdir,readFile,writeFile,copyFile,rm,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.join(root,'dist/pages');
const source=await readFile(path.join(root,'docs/USER_GUIDE.html'),'utf8');
const localManual='<a href="USER_GUIDE.md">글로 읽는 사용법</a>';
if(!source.includes(localManual))throw new Error('Update the hosted manual link mapping before publishing.');
// Pages hosts the guide and its media, without the repository's development documents.
const html=source.replace(localManual,'<a href="https://github.com/Dae12-Han/zeta-2.5d/blob/master/docs/USER_GUIDE.md">글로 읽는 사용법</a>');
const images=new Set([...html.matchAll(/\b(?:src|href|data-motion-src)="(images\/(?:user-guide|readme)\/[a-z0-9-]+\.(?:jpg|gif))"/g)].map(match=>match[1]));
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
await writeFile(path.join(output,'index.html'),html);
await writeFile(path.join(output,'.nojekyll'),'');
for(const relative of images){
 await mkdir(path.dirname(path.join(output,relative)),{recursive:true});
 await copyFile(path.join(root,'docs',relative),path.join(output,relative));
}

// Resolve links from a project Pages URL too: /zeta-2.5d/, rather than only a domain root.
const base=new URL('https://example.invalid/zeta-2.5d/');
const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]));
for(const match of html.matchAll(/\b(?:src|href|data-motion-src)="([^"]+)"/g)){
 const target=new URL(match[1],base);
 if(target.origin!==base.origin)continue;
 if(!target.pathname.startsWith(base.pathname))throw new Error('Link escapes site: '+match[1]);
 if(target.hash&&!ids.has(target.hash.slice(1)))throw new Error('Missing guide section: '+target.hash);
 const relative=decodeURIComponent(target.pathname.slice(base.pathname.length))||'index.html';
 if(!(await stat(path.join(output,relative))).isFile())throw new Error('Missing Pages asset: '+relative);
}
console.log(`Pages ready: dist/pages (guide, ${images.size} media files and .nojekyll; links verified)`);
