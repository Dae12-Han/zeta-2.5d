import {mkdir,readFile,writeFile,copyFile,rm,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.join(root,'dist/pages');
const images=[
 'scene','images','opening','touch','compose','choices','eye-contact',
 'chrome-developer','chrome-load','zeta-room-launch','fullscreen','scene-settings',
 'zeta-create-plot','zeta-image-menu','zeta-image-generator','zeta-image-download','register-image'
];
const source=await readFile(path.join(root,'docs/USER_GUIDE.html'),'utf8');
const localManual='<a href="USER_GUIDE.md">글로 읽는 사용법</a>';
if(!source.includes(localManual))throw new Error('Update the hosted manual link mapping before publishing.');
// Pages hosts the guide and its screenshots, without the repository's development documents.
const html=source.replace(localManual,'<a href="#start">사용법 다시 보기</a>');
await rm(output,{recursive:true,force:true});
await mkdir(path.join(output,'images/user-guide'),{recursive:true});
await writeFile(path.join(output,'index.html'),html);
await writeFile(path.join(output,'.nojekyll'),'');
for(const name of images){
 const relative=`images/user-guide/${name}.jpg`;
 await copyFile(path.join(root,'docs',relative),path.join(output,relative));
}

// Resolve links from a project Pages URL too: /zeta-miyeonsi/, rather than only a domain root.
const base=new URL('https://example.invalid/zeta-miyeonsi/');
const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]));
for(const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)){
 const target=new URL(match[1],base);
 if(target.origin!==base.origin)continue;
 if(!target.pathname.startsWith(base.pathname))throw new Error('Link escapes site: '+match[1]);
 if(target.hash&&!ids.has(target.hash.slice(1)))throw new Error('Missing guide section: '+target.hash);
 const relative=decodeURIComponent(target.pathname.slice(base.pathname.length))||'index.html';
 if(!(await stat(path.join(output,relative))).isFile())throw new Error('Missing Pages asset: '+relative);
}
console.log(`Pages ready: dist/pages (guide, ${images.length} screenshots and .nojekyll; links verified)`);
