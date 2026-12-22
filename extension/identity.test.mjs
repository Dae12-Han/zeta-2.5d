import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,createPublicKey} from 'node:crypto';
test('unpacked updates use a fixed public key and retain the extension storage origin',async()=>{
 const manifest=JSON.parse(await readFile(new URL('./manifest.json',import.meta.url)));
 const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url)));assert.equal(manifest.version,pkg.version);
 const bytes=Buffer.from(manifest.key,'base64');
 assert.equal(createPublicKey({key:bytes,format:'der',type:'spki'}).asymmetricKeyType,'rsa');
 const id=[...createHash('sha256').update(bytes).digest('hex').slice(0,32)].map(c=>String.fromCharCode(97+parseInt(c,16))).join('');
 assert.equal(id,'pkifhdilgnbhmbbinobfhkhibcaojkel');
 assert.deepEqual(manifest.permissions,['storage']);
 assert.deepEqual(manifest.optional_permissions ?? [],[]);
 assert.deepEqual(manifest.optional_host_permissions ?? [],[]);
 for(const field of ['action','background','side_panel']){
  assert.equal(Object.hasOwn(manifest,field),false,field);
 }
 assert.deepEqual(manifest.host_permissions,['https://assets-labs.zeta-ai.io/*']);
 assert.deepEqual(manifest.web_accessible_resources,[{resources:['src/character/detect.html','src/zeta/open-hand.webp','src/zeta/hair-hand.webp','src/zeta/cheek-hand.webp','src/zeta/pinch-hand.webp'],matches:['https://labs.zeta-ai.io/*']}]);
 assert.equal(manifest.content_scripts.length,1);
 assert.deepEqual(manifest.content_scripts[0].matches,['https://labs.zeta-ai.io/*/vn/*']);
});
