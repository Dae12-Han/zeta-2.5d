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
  if(url.protocol==='chrome-extension:')return route.continue();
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
 // Isolate composer tests from inference. Packaged tests exercise the real model.
 entry.js.splice(entry.js.indexOf('src/zeta/official-hover.js'),1,'hover-stub.js');
 await writeFile(path.join(folder,'hover-stub.js'),'globalThis.ZetaOfficialHover={start(){}};');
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
 document.addEventListener('commit-test',async event=>{
  document.body.dataset.result=String(await gesture?.commit(event.detail || '${action}'));
 });
 `);
 return open('',folder);
}

async function begin(page,ready=true){
 await page.evaluate(()=>document.dispatchEvent(new Event('begin-test')));
 await expect(page.locator('body')).toHaveAttribute('data-ready',String(ready));
}
async function commit(page,changed,text=action){
 await page.evaluate(detail=>{
  delete document.body.dataset.result;
  document.dispatchEvent(new CustomEvent('commit-test',{detail}));
 },text);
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

for(const label of ['','답장'])test('rich editor: empty prompt, toggle and identity, label='+label,async({},info)=>{
 const context=await withTestInput(info);
 try{
  const page=context.pages()[0];
  await page.goto(room);
  const button=page.getByRole('button',toggle);
  await expect(button).toBeVisible();
  await page.locator('textarea').evaluate((el,label)=>{
   el.outerHTML='<div contenteditable="true" style="white-space:pre-wrap"><p data-placeholder="행동이나 대사를 입력하세요"><br></p></div>';
   const editor=document.querySelector('[contenteditable]');
   if(label)editor.setAttribute('aria-label',label);
   editor.oninput=()=>editor.querySelector('[data-placeholder]')?.removeAttribute('data-placeholder');
  },label);
  const editor=page.locator('[contenteditable]');
  await begin(page);await commit(page,true);
  await expect(editor.locator('[data-placeholder]')).toHaveCount(0);
  await begin(page);await commit(page,false);
  await expect(editor.locator('p')).toHaveText([action]);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','false');
  await begin(page,false);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','true');
  const second='*볼을 부드럽게 쓰다듬는다.*';
  await begin(page);await commit(page,true,second);
  await expect(editor.locator('p')).toHaveText([action,second]);
  await begin(page);await commit(page,false,second);
  await expect(editor.locator('p')).toHaveText([action,second]);
  if(label)await page.evaluate(()=>history.pushState({},'', '/ko/vn/rooms/other'));
  else await editor.evaluate(el=>el.replaceWith(el.cloneNode(true)));
  await begin(page,false);
 }finally{await context.close();}
});

test('T06: returning to the original line does not restore a stale press',async({},info)=>{
 const context=await withTestInput(info);
 try{
  const page=context.pages()[0];
  await page.goto(room);
  await expect(page.getByRole('button',toggle)).toBeVisible();
  await begin(page);
  await page.locator('#line').evaluate(el=>{
   el.textContent='다음 장면';
   el.textContent='첫 장면';
  });
  await commit(page,false);
  await expect(page.getByRole('textbox')).toHaveValue('');
  await begin(page);await commit(page,true);
 }finally{await context.close();}
});

test('T08: unavailable reply explains failure without queuing an edit',async({},info)=>{
 const context=await withTestInput(info);
 try{
  const page=context.pages()[0];
  await page.goto(room);
  await expect(page.getByRole('button',toggle)).toBeVisible();
  const editor=page.getByRole('textbox');
  await editor.fill('원문');
  for(const key of ['disabled','readOnly','inert']){
   const target=key==='inert'?page.locator('form'):editor;
   await target.evaluate((el,key)=>{el[key]=true;},key);
   await begin(page);await commit(page,false);
   await expect(page.locator('output')).toContainText('답장을 입력할 수 있을 때');
   await target.evaluate((el,key)=>{el[key]=false;},key);
   await commit(page,false);
   await expect(editor).toHaveValue('원문');
  }
 }finally{await context.close();}
});

test('UX-02: showing a menu via its parent preserves the native click target',async()=>{
 const context=await open('');
 try{
  const page=context.pages()[0];
  await page.goto(room);
  const button=page.getByRole('button',toggle);
  await expect(button).toBeVisible();
  await page.evaluate(()=>{
   const wrapper=document.createElement('div');
   wrapper.style.display='none';
   wrapper.innerHTML='<button id="menu" style="position:fixed;top:0;right:0;width:95px;height:50px">메뉴</button>';
   document.body.append(wrapper);
   return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  await page.locator('#menu').evaluate(el=>{el.parentElement.style.display='block';});
  await expect.poll(()=>page.evaluate(()=>document.elementFromPoint(272,25).id)).toBe('menu');
  await expect(button).toBeVisible();
 }finally{await context.close();}
});

test('T06: switching visible dialogue nodes and back invalidates the gesture',async({},info)=>{
 const context=await withTestInput(info);
 try{
  const page=context.pages()[0];
  await page.goto(room);
  await expect(page.getByRole('button',toggle)).toBeVisible();
  const line=page.locator('#line');
  await line.evaluate(el=>el.insertAdjacentHTML('afterend','<p hidden>다음 장면</p>'));
  await begin(page);
  await line.evaluate(el=>{
   el.hidden=true;
   el.nextElementSibling.hidden=false;
   el.hidden=false;
   el.nextElementSibling.hidden=true;
  });
  await commit(page,false);
  await begin(page);
  for(const hide of [true,false])await line.evaluate((el,hide)=>{
   el.style.display=hide?'none':'block';
   el.nextElementSibling.hidden=!hide;
  },hide);
  await commit(page,false);
  await expect(page.getByRole('textbox')).toHaveValue('');
  await begin(page);await commit(page,true);
 }finally{await context.close();}
});

for(const hidden of [true,false])test('composer counter preserves the scene, aria-hidden='+hidden,async({},info)=>{
 const context=await withTestInput(info);
 try{
  const page=context.pages()[0];
  await page.goto(room);
  await expect(page.getByRole('button',toggle)).toBeVisible();
  const editor=page.getByRole('textbox');
  await editor.evaluate((el,hidden)=>{
   const count=document.createElement('span');
   if(hidden)count.setAttribute('aria-hidden','true');
   el.oninput=()=>{
    count.textContent=String(el.value.length);
    el.after(count);
   };
  },hidden);
  await begin(page);await commit(page,true);
  await expect(page.locator('output')).toBeEmpty();
  await expect(editor).toHaveValue(action);
  await begin(page);
  await page.locator('form span').evaluate(el=>el.remove());
  await commit(page,true,'*머리를 쓰다듬는다.*');
  await expect(editor).toHaveValue(action+'\n*머리를 쓰다듬는다.*');
  await expect(page.locator('output')).toBeEmpty();
 }finally{await context.close();}
});

test('T06: switching actors without changing the line cancels the press',async({},info)=>{
 const context=await withTestInput(info);
 try{
  const page=context.pages()[0];
  await page.goto(room);
  await expect(page.getByRole('button',toggle)).toBeVisible();
  const actor=page.locator('img').first();
  await actor.evaluate(el=>{
   const other=el.cloneNode();
   other.alt='다른 인물';
   other.hidden=true;
   el.after(other);
  });
  await begin(page);
  await actor.evaluate(el=>{
   el.hidden=true;
   el.nextElementSibling.hidden=false;
   el.hidden=false;
   el.nextElementSibling.hidden=true;
  });
  await commit(page,false);
  await begin(page);
  for(const hide of [true,false])await actor.evaluate((el,hide)=>{
   el.style.display=hide?'none':'block';
   el.nextElementSibling.hidden=!hide;
  },hide);
  await commit(page,false);
  await expect(page.getByRole('textbox')).toHaveValue('');
  await begin(page);
  await actor.evaluate(el=>{el.style.transform='translateY(2px)';});
  await commit(page,true);
 }finally{await context.close();}
});

test('UX-02: scrolling a native menu under the toggle preserves menu clicks',async()=>{
 const context=await open('');
 try{
  const page=context.pages()[0];
  await page.goto(room);
  const button=page.getByRole('button',toggle);
  await expect(button).toBeVisible();
  await page.evaluate(()=>{
   document.body.style.height='1600px';
   const menu=document.createElement('button');
   menu.id='menu';
   menu.style.cssText='position:absolute;top:600px;right:0;width:100px;height:50px';
   menu.onclick=()=>{menu.textContent='열림';};
   document.body.append(menu);
   return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  await page.evaluate(()=>window.scrollTo(0,600));
  await expect.poll(()=>page.evaluate(()=>document.elementFromPoint(270,26).id)).toBe('menu');
  await page.mouse.click(270,26);
  await expect(page.locator('#menu')).toHaveText('열림');
  await expect(button).toHaveAttribute('aria-pressed','true');
 }finally{await context.close();}
});

test('UX-02/FR-14: toggle remains operable between side controls and restores its position',async()=>{
 const context=await open('');
 try{
  const page=context.pages()[0];
  await page.goto(room);
  const button=page.getByRole('button',toggle);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','false');
  await page.evaluate(()=>{
   for(const side of ['left','right']){
    const rail=document.createElement('button');
    rail.className='rail';
    rail.style.cssText='position:fixed;top:0;'+side+':0;width:42px;height:100vh';
    document.body.append(rail);
   }
  });
  const centered=()=>button.evaluate(el=>{
   const box=el.getBoundingClientRect();
   return Math.abs(box.left+box.width/2-innerWidth/2)<1;
  });
  await expect.poll(centered).toBe(true);
  await expect(button).toBeVisible();
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','true');
  await button.press('Space');
  await expect(button).toHaveAttribute('aria-pressed','false');
  await button.focus();
  // Leave a 52px gap, too narrow for the full label.
  await page.locator('.rail').evaluateAll(rails=>rails.forEach(el=>{el.style.width='134px';}));
  await expect.poll(()=>button.evaluate(el=>el.getBoundingClientRect().width)).toBeLessThanOrEqual(52);
  await expect.poll(centered).toBe(true);
  await expect(button).toBeFocused();
  await page.keyboard.press('Space');
  await expect(button).toHaveAttribute('aria-pressed','true');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','false');
  await page.locator('.rail').evaluateAll(rails=>rails.forEach(el=>el.remove()));
  await expect.poll(()=>button.evaluate(el=>el.getBoundingClientRect().right)).toBe(310);
  await expect.poll(()=>button.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(52);
  await expect(button).toHaveText('터치 꺼짐');
 }finally{await context.close();}
});

test('official build leaves ordinary rooms untouched and activates inside the player',async()=>{
 const context=await open('');
 try{
  const page=context.pages()[0];
  const chat='https://zeta-ai.io/ko/rooms/regular';
  await page.route(chat,route=>route.fulfill({contentType:'text/html',body:'<meta charset=utf-8><textarea>원문</textarea>'}));
  await page.goto(chat);
  await expect(page.locator('textarea')).toHaveValue('원문');
  await expect(page.locator('[data-zeta-scene], [data-zeta-official-touch]')).toHaveCount(0);
  await expect(page.getByText('✧ 터치 장면')).toHaveCount(0);
  await page.goto('https://zeta-ai.io/ko/zeta-labs');
  const player=page.frameLocator('iframe');
  await expect(player.getByRole('button',toggle)).toHaveAttribute('aria-pressed','true');
  await expect(player.getByText('현재 대화방 연결하기')).toHaveCount(0);
  await expect(player.locator('[data-zeta-scene]')).toHaveCount(0);
  expect(context.serviceWorkers()).toHaveLength(0);
 }finally{await context.close();}
});

test('T17/T26: bundled detector maps real illustration landmarks and releases hover',async()=>{
 const context=await open('');
 try{
  const page=context.pages()[0];
  await page.goto(room);
  const button=page.getByRole('button',toggle);
  const actor=page.locator('main img');
  await expect(button).toHaveAttribute('aria-description','머리와 양쪽 볼 인식 완료');
  await expect(page.locator('[data-zone]')).toHaveCount(0);
  await page.keyboard.press('Alt+Shift+h');
  await expect(page.locator('[data-zone]')).toHaveCount(3);
  for(const part of ['hair','left','right']){
   const box=await page.locator('[data-zone="'+part+'"]').boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
   await expect(actor).toHaveCSS('cursor','none');
   const hand=page.locator('[data-hand="open"]');
   await expect(hand).toBeVisible();
   await expect(hand).toHaveCSS('pointer-events','none');
   const cursor=await hand.boundingBox();
   expect(Math.abs(cursor.x+cursor.width/2-box.x-box.width/2)).toBeLessThan(1);
   expect(Math.abs(cursor.y+cursor.height/2-box.y-box.height/2)).toBeLessThan(1);
   await expect(actor).toHaveAttribute('data-zeta-face-hover',part);
   await expect(page.locator('[data-zone="'+part+'"]')).toHaveAttribute('aria-label',/호버$/);
  }
  await page.mouse.down();
  await expect(page.locator('[data-hand="closed"] path').last()).toBeVisible();
  await page.mouse.up();
  await expect(page.getByRole('textbox')).toHaveValue('');
  await expect(page.locator('body')).not.toHaveAttribute('data-sent','yes');
  await page.mouse.move(10,15);
  await expect(page.locator('[data-hand]')).toHaveCount(0);
  await expect(actor).not.toHaveCSS('cursor','none');
  await actor.evaluate(el=>{el.style.width='300px';});
  await expect.poll(()=>page.locator('[data-zone="hair"]').evaluate(el=>el.getBoundingClientRect().left)).toBeGreaterThan(135);
  await page.mouse.move(156,30);
  await expect(page.locator('[data-hand="open"]')).toBeVisible();
  await page.evaluate(()=>{
   const menu=document.createElement('button');
   menu.style.cssText='position:fixed;left:140px;top:20px;width:32px;height:25px';
   menu.textContent='메뉴';
   document.body.append(menu);
  });
  await expect(page.locator('[data-hand]')).toHaveCount(0);
  await expect(actor).not.toHaveCSS('cursor','none');
  await page.getByRole('button',{name:'메뉴'}).evaluate(el=>el.remove());
  await page.route('**/empty.png',route=>route.fulfill({contentType:'image/png',body:Buffer.from(
   'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')}));
  await actor.evaluate(el=>{el.src='https://assets-labs.zeta-ai.io/assets/empty.png';});
  await expect(page.locator('[data-zone]')).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-description','얼굴을 찾지 못했어요.');
  await actor.evaluate(el=>{el.src='https://assets-labs.zeta-ai.io/assets/actor.webp';});
  await expect(page.locator('[data-zone]')).toHaveCount(3);
  await button.click();
  await expect(page.locator('[data-zone]')).toHaveCount(0);
  await expect(page.locator('[data-zeta-face-hover],[data-hand]')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
 }finally{await context.close();}
});

test('two actors have distinct hover zones and overlapping faces do not activate',async()=>{
 const context=await open('');
 try{
  const page=context.pages()[0];
  await page.setViewportSize({width:800,height:600});
  await page.goto(room);
  await page.locator('main img').evaluate(el=>{
   const other=el.cloneNode();
   other.alt='두 번째';
   other.src='https://assets-labs.zeta-ai.io/assets/second.webp';
   el.after(other);
  });
  await page.getByRole('button',toggle).click({modifiers:['Shift']});
  const hair=page.locator('[data-zone="hair"]');
  await expect(hair).toHaveCount(2);
  for(const marker of await hair.all()){
   const box=await marker.boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
   await expect(marker).toHaveAttribute('aria-label',/호버$/);
  }
  await page.locator('main img').evaluateAll(images=>{
   for(const image of images)image.style.cssText+=';position:fixed;left:0;top:0';
  });
  await expect.poll(async()=> (await hair.first().boundingBox()).x).toBeLessThan(110);
  const box=await hair.first().boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await expect(page.locator('[data-zeta-face-hover],[data-hand]')).toHaveCount(0);
 }finally{await context.close();}
});

test('hand renders in the embedded player with debug off and an underlying custom cursor',async()=>{
 const context=await open('');
 try{
  const page=context.pages()[0];
  await page.goto('https://zeta-ai.io/ko/zeta-labs');
  const player=page.frameLocator('iframe');
  const actor=player.locator('main img');
  await actor.evaluate(el=>el.style.setProperty('cursor','crosshair','important'));
  await expect(player.getByRole('button',toggle)).toHaveAttribute('aria-description','머리와 양쪽 볼 인식 완료');
  const toggleDebug=()=>player.getByRole('button',toggle).click({modifiers:['Shift']});
  await toggleDebug();
  const zone=player.locator('[data-zone="hair"]');
  await expect(zone).toBeVisible();
  const box=await zone.boundingBox();
  await toggleDebug();
  await expect(zone).toHaveCount(0);
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  const hand=player.locator('[data-hand]');
  await expect(hand).toBeVisible();
  await expect(hand.locator('path').first()).toBeVisible();
  await expect(actor).toHaveCSS('cursor','none',{timeout:2000});
  await expect(player.locator('[data-zone]')).toHaveCount(0);
  const clip=await hand.boundingBox();
  const openPixels=await page.screenshot({clip});
  await page.mouse.down();
  await expect(hand.locator('path').last()).toBeVisible();
  expect((await page.screenshot({clip})).equals(openPixels)).toBe(false);
  await page.mouse.up();
  await page.mouse.move(315,490);
  await expect(hand).toHaveCount(0);
  await expect(actor).toHaveCSS('cursor','crosshair');
  expect(await actor.evaluate(el=>el.style.getPropertyPriority('cursor'))).toBe('important');
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await expect(hand).toBeVisible();
  await actor.evaluate(el=>el.style.setProperty('cursor','help','important'));
  await expect(actor).toHaveCSS('cursor','none');
  await player.getByRole('button',toggle).focus();
  await page.keyboard.press('Space');
  await expect(hand).toHaveCount(0);
  await expect(actor).toHaveCSS('cursor','help');
 }finally{await context.close();}
});

test('stationary pointer follows a moving actor without another mouse event',async()=>{
 const context=await open('');
 try{
  const page=context.pages()[0];
  await page.goto(room);
  const actor=page.locator('main img');
  const toggleButton=page.getByRole('button',toggle);
  await expect(toggleButton).toHaveAttribute('aria-description','머리와 양쪽 볼 인식 완료');
  await actor.evaluate(el=>{el.style.transition='transform 250ms linear';});
  await toggleButton.click({modifiers:['Shift']});
  const hair=page.locator('[data-zone="hair"]');
  await expect(hair).toBeVisible();
  const box=await hair.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  const hand=page.locator('[data-hand]');
  await expect(hand).toBeVisible();
  const move=dx=>actor.evaluate(async(el,dx)=>{
   el.style.transform='translateX('+dx+'px)';
   await Promise.all(el.getAnimations().map(a=>a.finished));
  },dx);
  await move(70);
  await expect(hand).toHaveCount(0,{timeout:2000});
  await expect.poll(async()=> (await hair.boundingBox()).x).toBeCloseTo(box.x+70,0);
  await move(0);
  await expect(hand).toBeVisible();
 }finally{await context.close();}
});
