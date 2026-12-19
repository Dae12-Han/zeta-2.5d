import path from 'node:path';
import {parse,parseFragment} from 'parse5';
import {marked} from 'marked';
import GithubSlugger from 'github-slugger';

export function checkVersions(manifest,pkg,lock){
 const versions={
  'extension/manifest.json':manifest.version,
  'package.json':pkg.version,
  'package-lock.json':lock.version,
  'package-lock.json packages[""]':lock.packages?.['']?.version
 };
 if(!manifest.version||new Set(Object.values(versions)).size!==1){
  throw new Error('Version mismatch: '+Object.entries(versions).map(([name,value])=>name+'='+value).join(', '));
 }
}

export function docsOnly(files){
 // These two Markdown files ship in the unpacked extension.
 return files.length>0&&files.every(file=>
  file!=='docs/INSTALLATION.md'&&file!=='THIRD_PARTY_NOTICES.md'&&
  (/^(README\.md|docs\/.*\.md|docs\/USER_GUIDE\.html)$/.test(file)||file.startsWith('docs/images/'))
 );
}

export function checkLinks(files,read){
 const anchors=new Map(),links=[],errors=[];
 const directories=new Set(['.']);
 for(const file of files){
  for(let dir=path.posix.dirname(file);dir!=='.';dir=path.posix.dirname(dir))directories.add(dir);
  if(!/\.(md|html)$/i.test(file))continue;
  const ids=new Set(),source=read(file),slugger=new GithubSlugger();
  anchors.set(file,ids);
  function collectHtml(node){
   for(const {name,value} of node.attrs??[]){
    if(name==='id'||(node.tagName==='a'&&name==='name'))ids.add(value);
    if((node.tagName==='a'&&name==='href')||(node.tagName==='img'&&name==='src')){
     links.push([file,value]);
    }
   }
   for(const child of node.childNodes??[])collectHtml(child);
  }
  if(/\.html$/i.test(file))collectHtml(parse(source));
  else marked.walkTokens(marked.lexer(source),token=>{
   if(token.type==='link'||token.type==='image')links.push([file,token.href]);
   if(token.type==='html')collectHtml(parseFragment(token.text));
   if(token.type==='heading')ids.add(slugger.slug(token.tokens.map(t=>t.text??'').join('')));
  });
 }
 for(const [file,href] of links){
  if(/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href))continue;
  const [url,hash]=href.split('#');
  const local=decodeURIComponent(url.split('?')[0]);
  const target=local?path.posix.join(local.startsWith('/')?'.':path.posix.dirname(file),local).replace(/\/$/,''):file;
  if(!files.has(target)&&!directories.has(target))errors.push(file+' → '+href+' (missing path)');
  else if(hash&&anchors.has(target)&&!anchors.get(target).has(decodeURIComponent(hash)))errors.push(file+' → '+href+' (missing anchor)');
 }
 if(errors.length)throw new Error(errors.join('\n'));
}
