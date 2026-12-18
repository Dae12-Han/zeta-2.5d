import {test,expect,chromium} from '@playwright/test';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import path from 'node:path';

const extension=path.resolve('dist/extension');
const room='https://labs.zeta-ai.io/ko/vn/rooms/test';
const toggle={name:'캐릭터 터치'};
const action='*볼을 손가락으로 콕 찌른다.*';
const html=`<!doctype html><meta charset=utf-8>
<main><img alt="인물" width="230" height="300" style="object-fit:contain"
 src="https://assets-labs.zeta-ai.io/assets/actor.webp">
<section><p>인물</p><p id="line">첫 장면</p>
<button>신고</button><button>플레이 디렉팅</button><button>다음으로</button>
<form><textarea placeholder="행동이나 대사를 입력하세요"></textarea><button>전송</button></form>
</section></main>
<script>document.querySelector('form').onsubmit=e=>{e.preventDefault();document.body.dataset.sent='yes'};</script>`;

async function open(profile,folder=extension){
 const context=await chromium.launchPersistentContext(profile,{
  channel:'chromium',headless:true,viewport:{width:320,height:500},
  args:['--disable-extensions-except='+folder,'--load-extension='+folder]
 });
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin==='https://assets-labs.zeta-ai.io'){
   return route.fulfill({path:path.resolve('assets/characters/base.webp'),contentType:'image/webp'});
  }
  if(url.origin==='https://zeta-ai.io'){
   return route.fulfill({contentType:'text/html',body:'<iframe width="300" height="460" src="'+room+'"></iframe>'});
  }
  if(url.origin==='https://labs.zeta-ai.io')return route.fulfill({contentType:'text/html',body:html});
  return route.abort();
 });
 return context;
}

test('T15/T29/T30/T32: packaged toggle follows route, other rooms and browser restart',async({},info)=>{
 const profile=info.outputPath('profile');
 let context=await open(profile);
 try{
  let page=context.pages()[0];
  await page.goto('https://zeta-ai.io/ko/zeta-labs');
  const frame=page.frameLocator('iframe');
  const button=frame.getByRole('button',toggle);
  await expect(button).toHaveAttribute('aria-pressed','true');
  await frame.getByRole('button',{name:'신고'}).evaluate(el=>{
   el.style.cssText='position:fixed;top:0;right:0;width:80px;height:48px';
  });
  await expect.poll(()=>button.evaluate(el=>el.getBoundingClientRect().left)).toBeLessThan(100);
  await frame.getByRole('textbox').fill('원문');
  await button.click();
  await expect(button).toHaveText('터치 꺼짐');
  await expect(button).toBeEnabled();
  await expect(frame.getByRole('textbox')).toHaveValue('원문');
  await page.goto(room+'2');
  await expect(page.getByRole('button',toggle)).toHaveText('터치 꺼짐');
  await context.close();
  context=await open(profile);
  page=context.pages()[0];
  await page.goto(room);
  const restored=page.getByRole('button',toggle);
  await expect(restored).toHaveText('터치 꺼짐');
  await restored.press('Space');
  await expect(restored).toHaveText('터치 켜짐');
  await page.evaluate(()=>history.pushState({},'', '/ko/vn/plots/test'));
  await expect(restored).toHaveCount(0);
  await page.goBack();
  await expect(restored).toHaveCount(1);
  await page.goto('https://labs.zeta-ai.io/ko/vn/plots/test');
  await expect(restored).toHaveCount(0);
 }finally{await context.close();}
});

// A test-only consumer exercises the same isolated-world API as the next gesture PR.
// No event bridge or synthetic gesture is included in the distributed extension.
async function withTestInput(info){
 const folder=info.outputPath('fixture');
 await mkdir(path.join(folder,'src/zeta'),{recursive:true});
 const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));
 const entry=manifest.content_scripts.find(x=>x.js.includes('src/zeta/official-player.js'));
 for(const file of entry.js)await copyFile(path.join(extension,file),path.join(folder,file));
 entry.js.push('fixture.js');
 await writeFile(path.join(folder,'manifest.json'),JSON.stringify({
  manifest_version:3,name:'Test input',version:'1',permissions:['storage'],content_scripts:[entry]
 }));
 await writeFile(path.join(folder,'fixture.js'),`
 let gesture;
 document.addEventListener('begin-test',()=>{
  gesture=ZetaOfficialPlayer.begin();
  document.body.dataset.ready=String(!!gesture);
 });
 document.addEventListener('commit-test',async()=>{
  document.body.dataset.result=String(await gesture?.commit('${action}'));
 });
 `);
 return open('',folder);
}

async function begin(page,ready=true){
 await page.evaluate(()=>document.dispatchEvent(new Event('begin-test')));
 await expect(page.locator('body')).toHaveAttribute('data-ready',String(ready));
}
async function commit(page,changed){
 await page.evaluate(()=>{
  delete document.body.dataset.result;
  document.dispatchEvent(new Event('commit-test'));
 });
 await expect(page.locator('body')).toHaveAttribute('data-result',String(changed));
 await expect(page.locator('body')).not.toHaveAttribute('data-sent','yes');
}

for(const rich of [false,true])test('draft preservation, duplicate, stale scene and toggle, rich='+rich,async({},info)=>{
 const context=await withTestInput(info);
 try{
  const page=context.pages()[0];
  await page.goto(room);
  const button=page.getByRole('button',toggle);
  await expect(button).toHaveText('터치 켜짐');
  if(rich)await page.locator('textarea').evaluate(input=>{
   input.outerHTML='<div role="textbox" contenteditable="true" style="white-space:pre-wrap" aria-label="행동이나 대사를 입력하세요"><br></div>';
  });
  const editor=page.getByRole('textbox');
  const read=()=>rich?editor.innerText():editor.inputValue();
  await begin(page);await commit(page,true);
  expect(await read()).toBe(action);
  await editor.fill('오늘\n괜찮아?');
  await begin(page);await commit(page,true);
  await begin(page);await commit(page,false);
  const expected='오늘\n괜찮아?\n'+action;
  expect(await read()).toBe(expected);
  await editor.fill('원문');
  await begin(page);
  await page.locator('img').evaluate(el=>el.replaceWith(el.cloneNode()));
  await commit(page,false);
  await begin(page);
  await page.locator('#line').evaluate(p=>{p.textContent='새 장면';});
  await commit(page,false);
  await begin(page);
  await page.evaluate(()=>history.pushState({},'', '/ko/vn/rooms/b'));
  await commit(page,false);
  await begin(page);
  await button.click();
  await commit(page,false);
  await begin(page,false);
  await button.click();
  await editor.dispatchEvent('compositionstart');
  await begin(page);await commit(page,false);
  await editor.dispatchEvent('compositionend');
  expect(await read()).toBe('원문');
  await begin(page);await commit(page,true);
  expect(await read()).toBe('원문\n'+action);
  await editor.fill('다시 작성');
  await editor.evaluate(el=>el.addEventListener('input',()=>{
   queueMicrotask(()=>{
    if(el.tagName==='TEXTAREA')el.value='다시 작성';
    else el.innerText='다시 작성';
   });
  },{once:true}));
  await begin(page);await commit(page,false);
  expect(await read()).toBe('다시 작성');
  await editor.evaluate(el=>el.after(el.cloneNode(true)));
  await begin(page,false);
 }finally{await context.close();}
});
