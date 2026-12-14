import {BACKUP_LIMIT,encodeAppearanceBackup,decodeAppearanceBackup} from '../character/appearance-backup.mjs';

export function mountAppearanceBackup({store,refresh,doc=document}){
 const exportButton=doc.querySelector('#export-appearances'),importButton=doc.querySelector('#import-appearances'),input=doc.querySelector('#appearance-backup-file'),status=doc.querySelector('#appearance-transfer-status');
 let busy=false;
 async function run(action){
  if(busy)return;busy=true;exportButton.disabled=importButton.disabled=true;
  try{await action();}catch(error){status.textContent=error.message||'외형 백업을 처리하지 못했어요. 다시 시도해 주세요.';}
  finally{busy=false;exportButton.disabled=importButton.disabled=false;}
 }
 exportButton.addEventListener('click',()=>void run(async()=>{
  const entries=await store.entries(),text=await encodeAppearanceBackup(entries);
  if(!entries.length)throw new Error('백업할 등록 이미지가 없어요. 먼저 전신 외형을 저장해 주세요.');
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),anchor=doc.createElement('a');
  anchor.href=url;anchor.download='zeta-miyeonsi-appearances.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
  status.textContent=`캐릭터 ${entries.length}개의 외형 백업을 다운로드했어요. 이미지가 들어 있으니 개인 파일로 보관해 주세요.`;
 }));
 importButton.addEventListener('click',()=>void run(async()=>{
  const file=input.files[0];
  if(!file)throw new Error('가져올 외형 백업 파일을 먼저 골라 주세요.');
  if(file.size>BACKUP_LIMIT)throw new Error('외형 백업은 전체 64MB 이하여야 해요.');
  const entries=decodeAppearanceBackup(await file.text());await store.putMany(entries);
  await refresh();input.value='';status.textContent=`캐릭터 ${entries.length}개의 외형을 가져왔어요. 다른 캐릭터의 기존 등록도 유지했어요.`;
 }));
}
