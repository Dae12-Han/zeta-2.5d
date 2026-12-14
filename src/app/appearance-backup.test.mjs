import test from 'node:test';
import assert from 'node:assert/strict';
import {mountAppearanceBackup} from './appearance-backup.mjs';
import {encodeAppearanceBackup} from '../character/appearance-backup.mjs';
function fixture(){
 const controls=new Map();
 for(const id of ['export-appearances','import-appearances','appearance-backup-file','appearance-transfer-status'])controls.set('#'+id,{files:[],value:'',textContent:'',disabled:false,addEventListener(type,fn){this[type]=fn;}});
 const saved=new Map([['other',{kind:'sample'}]]);let writes=0,refreshes=0;
 mountAppearanceBackup({doc:{querySelector:s=>controls.get(s)},store:{putMany:async entries=>{writes++;for(const {key,value} of entries)saved.set(key,value);}},refresh:async()=>{refreshes++;}});
 return {controls,saved,writes:()=>writes,refreshes:()=>refreshes};
}
async function importFile(f,text){
 const file=new Blob([text]);file.text=async()=>text;f.controls.get('#appearance-backup-file').files=[file];
 f.controls.get('#import-appearances').click();
 await new Promise(resolve=>setImmediate(resolve));
}
test('import validates all records before any storage write and refreshes only after success',async()=>{
 const f=fixture(),text=await encodeAppearanceBackup([{key:'new',value:{kind:'sample'}}]);
 const invalid=JSON.parse(text);invalid.entries.push({key:'bad',value:{kind:'files',base:null,joy:null}});
 await importFile(f,JSON.stringify(invalid));assert.equal(f.writes(),0);assert.equal(f.refreshes(),0);assert.equal(f.saved.size,1);
 await importFile(f,text);assert.equal(f.writes(),1);assert.equal(f.refreshes(),1);assert.deepEqual(f.saved.get('new'),{kind:'sample'});assert.equal(f.saved.has('other'),true);
 assert.match(f.controls.get('#appearance-transfer-status').textContent,/1個|1개/);assert.equal(f.controls.get('#import-appearances').disabled,false);
});
