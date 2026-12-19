import {readFile,writeFile,mkdir,rename,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const {assets}=JSON.parse(await readFile(new URL('./runtime-assets.json',import.meta.url),'utf8'));
const verifyOnly=process.argv.includes('--verify');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const asset of assets){
  const target=typeof asset.path==='string'?path.resolve(root,asset.path):'';
  if(!target.startsWith(path.join(root,'vendor/mediapipe')+path.sep)||!asset.path.startsWith('vendor/mediapipe/')){
    throw new Error('Invalid runtime asset path');
  }
  const url=new URL(asset.url);
  if(url.protocol!=='https:'||!['cdn.jsdelivr.net','storage.googleapis.com'].includes(url.hostname))throw new Error('Invalid asset host');
  let existing;
  try{existing=await readFile(target);}catch(error){if(error.code!=='ENOENT')throw error;}
  if(existing?.byteLength===asset.bytes&&digest(existing)===asset.sha256){
    console.log('Verified '+asset.path);continue;
  }
  if(verifyOnly)throw new Error('Missing or changed asset: '+asset.path+'; run npm run assets');
  const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw new Error('Asset download failed: '+asset.path+' HTTP '+response.status);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(bytes.length!==asset.bytes||digest(bytes)!==asset.sha256)throw new Error('Asset integrity mismatch: '+asset.path);
  await mkdir(path.dirname(target),{recursive:true});
  const temporary=target+'.download-'+process.pid;
  try{await writeFile(temporary,bytes);await rename(temporary,target);}
  finally{await rm(temporary,{force:true});}
  console.log('Prepared '+asset.path);
}
