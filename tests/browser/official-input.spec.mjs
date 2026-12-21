import {test,expect,chromium} from '@playwright/test';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import path from 'node:path';

const extension=path.resolve('dist/extension');
const room='https://labs.zeta-ai.io/ko/vn/rooms/test';
const toggle={name:'캐릭터 터치'};
const action='*인물의 볼을 손가락으로 콕 찌른다.*';
const pullAction='*인물의 볼을 살짝 잡아당긴다.*';
const hairAction='*인물의 머리를 부드럽게 쓰다듬는다.*';
const secondTap = '*둘째의 볼을 손가락으로 콕 찌른다.*';
const secondPull = '*둘째의 볼을 살짝 잡아당긴다.*';
const secondHair = '*둘째의 머리를 부드럽게 쓰다듬는다.*';
const html=`<!doctype html><meta charset=utf-8>
<main><img alt="인물" width="230" height="300" style="object-fit:contain"
 src="https://assets-labs.zeta-ai.io/assets/actor.webp">
<section><p>인물</p><p id="line">첫 장면</p>
<button>신고</button><button>플레이 디렉팅</button><button>다음으로</button>
<form><textarea placeholder="행동이나 대사를 입력하세요"></textarea><button>전송</button></form>
</section></main>
<script>document.querySelector('form').onsubmit=e=>{e.preventDefault();document.body.dataset.sent='yes'};</script>`;

async function mockEmptyImage(page) {
  await page.route('**/empty.png',route=>route.fulfill({contentType:'image/png',body:Buffer.from(
   'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')}));
}

async function open(profile,folder=extension,deviceScaleFactor=1,args=[]){
 const context=await chromium.launchPersistentContext(profile,{
  channel:'chromium',headless:true,deviceScaleFactor,viewport:{width:320,height:500},
  args:['--disable-extensions-except='+folder,'--load-extension='+folder,...args]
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
  await expect(restored).toHaveAttribute('aria-pressed','true');
  await expect(restored).toHaveAttribute('title','캐릭터 터치 끄기');
  await restored.press('Enter');
  await expect(restored).toHaveAttribute('aria-pressed','false');
  await expect(restored).toBeEnabled();
  await page.goto('https://labs.zeta-ai.io/ko/vn/plots/test');
  await expect(restored).toHaveCount(0);
 }finally{await context.close();}
});

// Composer-only tests isolate editor transactions from gesture detection.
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
  // A menu covering even the compact slot hides the control until space returns.
  await page.locator('.rail').evaluateAll(rails=>rails.forEach(el=>{el.style.width='50vw';}));
  await expect(page.locator('[data-zeta-official-touch]')).toHaveCSS('visibility','hidden');
  await page.locator('.rail').evaluateAll(rails=>rails.forEach(el=>el.remove()));
  await expect(button).toBeVisible();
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
  await expect(page.getByRole('textbox')).toHaveValue('');
  await page.mouse.up();
  await expect(page.getByRole('textbox')).toHaveValue(action,{timeout:2000});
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
  await mockEmptyImage(page);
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

// Pointer tests use the unchanged extension from dist, including its player mount.
async function prepareCheeks(context) {
  const page = context.pages()[0];
  await page.setViewportSize({width: 1000, height: 900});
  await page.goto(room);
  await page.locator('main img').evaluate(img => {
    img.width = 760;
    img.height = 680;
    window.addEventListener('pointerdown', event => { window.lastPress = event; }, true);
    document.body.dataset.progress = '0';
    img.addEventListener('click', () => document.body.dataset.progress++);
    document.querySelector('button').addEventListener('click', () => {
      document.body.dataset.menu = String(Number(document.body.dataset.menu || 0) + 1);
    });
  });
  await page.getByRole('button', toggle).click({modifiers: ['Shift']});
  await expect(page.locator('[data-zone="left"]')).toHaveCount(1);
  return page;
}

// Image replacement can remove the marker between two frames. Poll the
// current coordinates atomically, including the gap before the new marker.
function leftMarkerY(page) {
  return page.locator('[data-zone="left"]').evaluateAll(nodes => {
    const rect = nodes.length === 1 && nodes[0].getBoundingClientRect();
    return rect && rect.height ? rect.y + rect.height / 2 : NaN;
  });
}

async function cheekCenter(page, part) {
  const box = await page.locator('[data-zone="' + part + '"]').boundingBox();
  return {x: box.x + box.width / 2, y: box.y + box.height / 2};
}

for (const rich of [false, true]) test('T01/T04/T27: packaged cheek demo preserves selected text, rich=' + rich, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const left = await cheekCenter(page, 'left'), right = await cheekCenter(page, 'right');
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    if (rich) await page.locator('textarea').evaluate(el => {
      el.outerHTML = '<div role="textbox" contenteditable="true" style="white-space:pre-wrap" aria-label="행동이나 대사를 입력하세요"><b>괜찮아?</b></div>';
    });
    const editor = page.getByRole('textbox'), canvas = page.locator('main canvas');
    const read = () => rich ? editor.innerText() : editor.inputValue();
    if (!rich) await editor.fill('괜찮아?');
    await editor.selectText();
    await editor.evaluate(el => {
      const log = document.body.dataset;
      log.edits = log.effects = '0';
      // A rich editor may emit separate events for the newline and its text.
      el.addEventListener('input', () => log.edits++);
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node.nodeName === 'CANVAS' && !node.hasAttribute('data-zeta-gaze')) log.effects++;
        }
      }).observe(document.querySelector('main'), {childList: true, subtree: true});
    });
    const body = page.locator('body');
    let firstEdits;
    for (const count of [1, 2]) {
      await page.mouse.move(left.x, left.y);
      await page.mouse.down();
      expect(await read()).toBe(count === 1 ? '괜찮아?' : '괜찮아?\n' + action);
      await page.mouse.up();
      await expect(body).toHaveAttribute('data-effects', String(count));
      await expect(canvas).toHaveCount(0);
      expect(await read()).toBe('괜찮아?\n' + action);
      if (count === 1) firstEdits = Number(await body.getAttribute('data-edits'));
      expect(firstEdits).toBeGreaterThan(0);
      await expect(body).toHaveAttribute('data-edits', String(firstEdits));
    }
    await page.mouse.move(right.x, right.y);
    await page.mouse.down();
    await page.mouse.move(right.x + 4, right.y);
    await expect(canvas).toBeVisible();
    expect(await read()).toBe('괜찮아?\n' + action);
    await page.mouse.up();
    await expect(canvas).toHaveCount(0);
    expect(await read()).toBe(['괜찮아?', action, pullAction].join('\n'));
    if (rich) await expect(editor.locator('b').first()).toHaveText('괜찮아?');
    expect(Number(await body.getAttribute('data-edits'))).toBeGreaterThan(firstEdits);
    await expect(body).toHaveAttribute('data-effects', '3');
    await expect(body).toHaveAttribute('data-progress', '0');
    await editor.selectText();
    await page.keyboard.press('Backspace');
    // Chromium leaves a placeholder <br> in an empty contenteditable.
    expect(rich ? await editor.textContent() : await editor.inputValue()).toBe('');
    await page.mouse.click(left.x, left.y);
    expect(await read()).toBe(action);
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T04: rich drafts distinguish a terminal caret break from an intentional blank line', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    await page.setViewportSize({width: 1000, height: 1100});
    await page.locator('textarea').evaluate(el => {
      el.outerHTML = '<div contenteditable="true" style="white-space:pre-wrap" aria-label="행동이나 대사를 입력하세요"></div>';
    });
    const editor = page.locator('[contenteditable]');
    for (const keys of [['Shift+Enter', 'Backspace'], ['Shift+Enter'], ['Enter', 'Enter'], []]) {
      await editor.evaluate((el, useBreak) => {
        el.innerHTML = useBreak ? '<p>원문<br></p>' : '<p><br></p>';
        el.focus();
      }, !keys.length);
      if (keys.length) await page.keyboard.insertText('원문');
      for (const key of keys) await page.keyboard.press(key);
      const {x, y} = await cheekCenter(page, 'left');
      for (let n = 0; n < 2; n++) {
        await page.mouse.click(x, y);
        await expect(page.locator('main canvas')).toHaveCount(0);
        const lines = await editor.evaluate(el => [...el.children].map(p => p.innerText.trimEnd()).join('\n'));
        expect(lines).toBe('원문' + (keys[0] === 'Enter' ? '\n\n' : '\n') + action);
        expect(await page.locator('[data-zeta-official-touch] output[role=status]').textContent()).toBe('');
      }
    }
    await editor.evaluate(el => { el.innerHTML = '<b>굵게</b><br>끝<br>'; });
    const {x, y} = await cheekCenter(page, 'left');
    for (let n = 0; n < 2; n++) {
      await page.mouse.click(x, y);
      await expect(page.locator('main canvas')).toHaveCount(0);
      await expect(editor.locator('b')).toHaveText('굵게');
      await expect(editor.locator('div')).toHaveText([action]);
      expect(await editor.textContent()).toBe('굵게끝' + action);
      expect(await page.locator('[data-zeta-official-touch] output[role=status]').textContent()).toBe('');
    }
  } finally { await context.close(); }
});

async function touch(page, {x, y}, part) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (part === 'hair') await page.mouse.move(x + 8, y);
  await page.mouse.up();
}

for (const part of ['hair', 'left']) test('T22: composition keeps focus on ' + part, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, part);
    const editor = page.locator('textarea'), body = page.locator('body');
    const cdp = await context.newCDPSession(page);
    await editor.fill('원문');
    await editor.evaluate(el => el.addEventListener('compositionend', () => document.body.dataset.ended = 'yes'));
    await cdp.send('Input.imeSetComposition', {text: '한', selectionStart: 1, selectionEnd: 1});
    await touch(page, {x, y}, part);
    expect(await body.getAttribute('data-progress')).toBe('0');
    await expect(editor).toBeFocused();
    await expect(body).not.toHaveAttribute('data-ended', 'yes');
    await expect(editor).toHaveValue('원문한');
    await expect(page.locator('[data-zeta-official-touch] output[role=status]')).toContainText('글자 입력');
    await cdp.send('Input.insertText', {text: '한'});
    await expect(body).toHaveAttribute('data-ended', 'yes');
    await touch(page, {x, y}, part);
    await expect(editor).toHaveValue('원문한\n' + (part === 'hair' ? hairAction : action));
    await page.locator('main img').click({position: {x: 10, y: 10}});
    await expect(body).toHaveAttribute('data-progress', '1');
  } finally { await context.close(); }
});

// Hold the editor's timers until the keystroke has reached the page.
async function editDuringConfirmation(page, cdp, edit) {
  await page.mouse.down();
  await cdp.send('Emulation.setVirtualTimePolicy', {policy: 'pause'});
  try {
    await page.mouse.up();
    await edit();
  } finally {
    const elapsed = new Promise(resolve => cdp.once('Emulation.virtualTimeBudgetExpired', resolve));
    await cdp.send('Emulation.setVirtualTimePolicy', {policy: 'advance', budget: 250});
    await elapsed;
  }
}

test('T22: typing during the 80ms confirmation does not prompt another insertion', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'left');
    const editor = page.locator('textarea');
    const cdp = await context.newCDPSession(page);
    for (const ime of [true, false]) {
      await editor.fill('원문');
      await page.mouse.move(x, y);
      await editDuringConfirmation(page, cdp, async () => {
        if (ime) await cdp.send('Input.imeSetComposition', {text: '나', selectionStart: 1, selectionEnd: 1});
        else await page.keyboard.type('!?');
      });
      await expect(editor).toHaveValue('원문\n' + action + (ime ? '나' : '!?'));
      await expect(page.locator('[data-zeta-official-touch] output[role=status]')).toBeEmpty({timeout: 500});
      if (ime) await cdp.send('Input.insertText', {text: '나'});
    }
  } finally { await context.close(); }
});

test('FR-04: a keystroke cannot hide a rejected cheek insertion during confirmation', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'left');
    const editor = page.locator('textarea');
    const status = page.locator('[data-zeta-official-touch] output[role=status]');
    const cdp = await context.newCDPSession(page);
    const draft = '원문\n' + action;
    for (const mode of ['maxlength', 'cancel', 'accepted']) {
      await editor.evaluate((el, {mode, limit}) => {
        el.value = '원문';
        el.maxLength = mode === 'maxlength' ? limit : 5000;
        el.onbeforeinput = event => {
          if (mode === 'cancel') event.preventDefault();
        };
        // The controlled editor rejects the extension write after the keystroke.
        el.addEventListener('input', () => {
          setTimeout(() => { el.value = '원문'; }, 40);
        }, {once: true});
      }, {mode, limit: draft.length});
      await page.mouse.move(x, y);
      await editDuringConfirmation(page, cdp, async () => {
        expect(await editor.inputValue()).toBe(draft);
        await page.keyboard.type('!');
        expect(await editor.inputValue()).toBe(mode === 'accepted' ? draft + '!' : draft);
      });
      expect(await editor.inputValue()).toBe('원문');
      expect.soft(await status.textContent(), mode).toContain('담긴 문장을 직접 확인');
    }
  } finally { await context.close(); }
});

test('FR-06: a deferred second press keeps its notice after the first confirmation', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'left');
    const editor = page.locator('textarea').first();
    const status = page.locator('[data-zeta-official-touch] output[role=status]');
    const cdp = await context.newCDPSession(page);
    for (const mode of ['missing', 'ambiguous', 'composing']) {
      await editor.fill('원문');
      await page.mouse.move(x, y);
      let notice;
      await editDuringConfirmation(page, cdp, async () => {
        expect(await editor.inputValue()).toBe('원문\n' + action);
        if (mode === 'missing') await editor.evaluate(el => { el.hidden = true; });
        if (mode === 'ambiguous') await editor.evaluate(el => el.after(el.cloneNode()));
        if (mode === 'composing') {
          // The editor rolled back the first write before the user resumed typing.
          await editor.evaluate(el => { el.value = '원문'; });
          await cdp.send('Input.imeSetComposition', {text: '나', selectionStart: 1, selectionEnd: 1});
        }
        await page.mouse.click(x, y);
        notice = await status.textContent();
        if (mode === 'missing') expect(notice).toBe('');
        else expect(notice).toContain(mode === 'composing' ? '글자 입력' : '입력창을 하나만');
      });
      expect.soft(await status.textContent(), mode).toBe(notice);
      expect(await editor.inputValue()).toBe(mode === 'composing' ? '원문나' : '원문\n' + action);
      if (mode === 'missing') await editor.evaluate(el => { el.hidden = false; });
      if (mode === 'ambiguous') await page.locator('textarea').nth(1).evaluate(el => el.remove());
      if (mode === 'composing') await cdp.send('Input.insertText', {text: '나'});
    }
    await page.mouse.click(x, y);
    await expect(editor).toHaveValue('원문나\n' + action);
    await expect(status).toBeEmpty();
  } finally { await context.close(); }
});

test('FR-01/07: bare contenteditable replies block preview and preserve native clicks', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'right');
    const status = page.locator('[data-zeta-official-touch] output[role=status]');
    const body = page.locator('body');
    await page.locator('textarea').evaluate(el => {
      el.outerHTML = '<div contenteditable aria-label="행동이나 대사를 입력하세요">첫째</div>' +
        '<div contenteditable="" aria-label="행동이나 대사를 입력하세요">둘째</div>';
      document.addEventListener('input', () => document.body.dataset.edited = 'yes');
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node.nodeName === 'CANVAS' && !node.hasAttribute('data-zeta-gaze')) document.body.dataset.painted = 'yes';
        }
      }).observe(document.querySelector('main'), {childList: true, subtree: true});
    });
    const replies = page.locator('[contenteditable]');
    async function expectBlocked(clicks) {
      await page.mouse.click(x, y);
      await expect(status).toContainText('입력창을 하나만', {timeout: 2000});
      await expect(body).toHaveAttribute('data-progress', String(clicks));
      await expect(body).not.toHaveAttribute('data-painted', 'yes');
    }
    await expectBlocked(1);
    await replies.last().evaluate(el => { el.hidden = true; });
    await expectBlocked(2);
    await replies.last().evaluate(el => {
      el.hidden = false;
      el.contentEditable = 'true';
    });
    await expectBlocked(3);

    await replies.evaluateAll(nodes => nodes.forEach(node => { node.hidden = true; }));
    await page.mouse.click(x, y);
    await expect(status).toBeEmpty();
    await expect(body).toHaveAttribute('data-painted', 'yes');
    await expect(body).toHaveAttribute('data-progress', '3');
    await expect(replies).toHaveText(['첫째', '둘째']);
    await expect(body).not.toHaveAttribute('data-edited', 'yes');
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('FR-01/06: repeated presses cannot switch drafts when a rich editor loses its prompt', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'left');
    const status = page.locator('[data-zeta-official-touch] output[role=status]');
    await page.locator('textarea').evaluate(el => {
      el.outerHTML = '<div contenteditable="true" aria-label="답장"><p data-placeholder="행동이나 대사를 입력하세요"><br></p></div>';
      const rich = document.querySelector('[contenteditable]');
      rich.oninput = () => rich.querySelector('[data-placeholder]')?.removeAttribute('data-placeholder');
    });
    const rich = page.locator('[contenteditable]');
    await rich.focus();
    await page.keyboard.insertText('원문');
    await expect(rich.locator('[data-placeholder]')).toHaveCount(0);
    await rich.evaluate(el => el.insertAdjacentHTML('afterend',
      '<textarea placeholder="행동이나 대사를 입력하세요">다른 초안</textarea>'));
    const other = page.locator('textarea');
    for (let i = 0; i < 2; i++) {
      await page.mouse.click(x, y);
      expect.soft(await status.textContent()).toContain('입력창을 하나만');
      expect.soft(await other.inputValue()).toBe('다른 초안');
      await expect(rich).toHaveText('원문');
    }
    await other.evaluate(el => el.remove());
    await rich.evaluate(el => { el.hidden = true; });
    await page.mouse.click(x, y);
    await rich.evaluate(el => { el.hidden = false; });
    await expect(rich).toHaveText('원문');
    await page.mouse.click(x, y);
    await expect(rich.locator('p')).toHaveText(['원문', action], {timeout: 2000});
    await expect(status).toBeEmpty();
    // Reusing the same element for a different purpose must revoke its identity.
    await rich.evaluate(el => { el.setAttribute('aria-label', '검색'); el.textContent = '검색어'; });
    await page.mouse.click(x, y);
    await expect(status).toContainText('입력창을 하나만');
    await expect(rich).toHaveText('검색어');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('FR-06: changing the reply editor before or after release gives the right notice', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'left');
    const editor = page.locator('textarea').first();
    const status = page.locator('[data-zeta-official-touch] output[role=status]');
    const cdp = await context.newCDPSession(page);
    for (const mode of ['replaced', 'hidden', 'ambiguous']) {
      const change = () => editor.evaluate((el, mode) => {
        if (mode === 'replaced') el.replaceWith(el.cloneNode(true));
        if (mode === 'hidden') el.hidden = true;
        if (mode === 'ambiguous') el.after(el.cloneNode(true));
      }, mode);
      const restore = async () => {
        if (mode === 'hidden') await editor.evaluate(el => { el.hidden = false; });
        if (mode === 'ambiguous') await page.locator('textarea').nth(1).evaluate(el => el.remove());
      };
      await editor.fill('원문');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 4, y);
      await expect(page.locator('main canvas')).toBeVisible();
      await change();
      await page.mouse.up();
      expect.soft(await status.textContent(), mode).toContain(mode === 'replaced' ? '입력창이 바뀌' : '입력창을 하나만');
      await restore();
      await expect(page.locator('main canvas')).toHaveCount(0);
      await expect(editor).toHaveValue('원문');

      await page.mouse.move(x, y);
      await editDuringConfirmation(page, cdp, change);
      expect.soft(await status.textContent(), mode).toContain('담긴 문장을 직접 확인');
      await restore();
      await expect(editor).toHaveValue('원문\n' + action);
    }
    // A genuine scene change during the same confirmation still takes precedence.
    await editor.fill('원문');
    await page.mouse.move(x, y);
    await editDuringConfirmation(page, cdp, () => page.locator('#line').evaluate(line => {
      line.textContent = '새 장면';
    }));
    expect(await status.textContent()).toContain('장면이 바뀌');
    await expect(editor).toHaveValue('원문\n' + action);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

for (const part of ['hair', 'left'])
test('T08/T22/T30/T31: no queued input after blocking or disabling ' + part, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea'), body = page.locator('body');
    const {x, y} = await cheekCenter(page, part);
    const expected = part === 'hair' ? hairAction : action;
    const status = page.locator('[data-zeta-official-touch] output[role="status"]');
    await editor.fill('원문');
    for (const [attribute, value, reason] of [
      ['readonly', '', '답장을 입력'], ['maxlength', '4', '입력 한도']
    ]) {
      await editor.evaluate((el, pair) => el.setAttribute(...pair), [attribute, value]);
      await touch(page, {x, y}, part);
      await expect(status).toContainText(reason);
      await editor.evaluate((el, attr) => el.removeAttribute(attr), attribute);
      await expect(page.locator('main canvas')).toHaveCount(0);
      await expect(editor).toHaveValue('원문');
    }
    await editor.dispatchEvent('compositionstart');
    await touch(page, {x, y}, part);
    await expect(status).toContainText('글자 입력');
    await editor.dispatchEvent('compositionend');
    await expect(editor).toHaveValue('원문');
    await touch(page, {x, y}, part);
    await expect(editor).toHaveValue('원문\n' + expected);
    const button = page.getByRole('button', toggle);
    await button.press('Space');
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    const clicks = Number(await body.getAttribute('data-progress'));
    await page.mouse.click(x, y);
    await expect(body).toHaveAttribute('data-progress', String(clicks + 1));
    await page.mouse.down();
    await page.mouse.move(x + 4, y);
    await page.mouse.up();
    await expect(page.locator('main canvas,[data-hand]')).toHaveCount(0);
    await expect(editor).toHaveValue('원문\n' + expected);
    await editor.fill('');
    await expect(button).toBeEnabled();
    await button.press('Space');
    await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    await expect(editor).toHaveValue('');
    await touch(page, {x, y}, part);
    await expect(editor).toHaveValue(expected);
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T40: scrolling a long draft keeps the pull, scrolling the scene cancels it', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea'), scene = page.locator('main');
    const canvas = scene.locator('canvas');
    await scene.evaluate(el => { el.style.cssText = 'height:650px;overflow:auto'; });
    const {x, y} = await cheekCenter(page, 'left');
    const draft = '첫 줄\n둘째 줄\n셋째 줄\n마지막 줄';
    await editor.evaluate((el, text) => { el.value = text; }, draft);
    const scroll = locator => locator.evaluate(el => new Promise(resolve => {
      el.addEventListener('scroll', () => resolve(el.scrollTop), {once: true});
      el.scrollTop = 2;
    }));
    for (const target of [editor, scene]) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 4, y);
      await expect(canvas).toBeVisible();
      expect(await scroll(target)).toBeGreaterThan(0);
      if (target === editor) await expect(canvas).toBeVisible({timeout: 1500});
      else await expect(canvas).toHaveCount(0);
      await page.mouse.up();
      await expect(editor).toHaveValue(target === editor ? draft + '\n' + pullAction : draft);
      await expect(canvas).toHaveCount(0);
      await editor.evaluate((el, text) => { el.value = text; }, draft);
    }
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('NFR-01: packaged touch releases write once within the input budget', async ({}, info) => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea');
    const requests = [];
    context.on('request', request => requests.push(request.method()));
    await editor.evaluate(el => {
      window.addEventListener('pointerup', () => {
        const start = performance.now();
        const times = [];
        window.result = new Promise(resolve => setTimeout(() => {
          el.oninput = null;
          resolve({times, value: el.value});
        }, 90));
        el.oninput = () => times.push(performance.now() - start);
      }, true);
    });
    const measurements = {};
    for (const [id, delta, expected] of [['M2', 8, hairAction], ['M9', 0, action], ['M10', 4, pullAction]]) {
      const {x, y} = await cheekCenter(page, id === 'M2' ? 'hair' : 'left');
      const samples = [];
      for (let i = 0; i < 20; i++) {
        await editor.fill('');
        await page.evaluate(() => { window.result = null; });
        await page.mouse.move(x, y);
        await page.mouse.down();
        if (delta) await page.mouse.move(x + delta, y);
        await expect(editor).toHaveValue('');
        await page.mouse.up();
        const {times, value} = await page.evaluate(() => window.result);
        expect(times).toHaveLength(1);
        expect(value).toBe(expected);
        samples.push(times[0]);
      }
      measurements[id] = samples;
      expect(samples.filter(ms => ms <= 200).length).toBeGreaterThanOrEqual(19);
    }
    await writeFile(info.outputPath('reply-ms.json'), JSON.stringify(measurements));
    expect(requests).toEqual([]);
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

for (const scale of [1, 2]) test('T12/T19: click ownership and chord release, scale ' + scale, async () => {
  const context = await open('', extension, scale);
  try {
    const page = await prepareCheeks(context);
    const body = page.locator('body');
    // T12 requires both diameters >=24 CSS px. This full-body sample is small.
    await page.setViewportSize({width: 1850, height: 1850});
    await page.locator('main img').evaluate(img => { img.width = 1800; img.height = 1680; });
    const left = page.locator('[data-zone="left"]');
    await expect.poll(async () => {
      const rect = await left.boundingBox();
      return Math.min(rect.width, rect.height);
    }).toBeGreaterThanOrEqual(24);
    const box = await left.boundingBox();
    const cx = Math.floor(box.x + box.width / 2), cy = Math.floor(box.y + box.height / 2);
    const editor = page.locator('textarea');
    let menus = 0;
    for (const [fraction, delta, expected, order] of [
      [0, 0, action], [0, 5, action], [0, 6, pullAction], [.625, 0, action], [.625, 6, pullAction], [.625, 5.625, action],
      [.625, 0, null, 'left'], [.625, 0, null, 'right'], [0, 8, pullAction, 'return']
    ]) {
      await editor.fill('');
      const x = cx + fraction, y = cy + fraction;
      await page.mouse.move(x, y);
      await page.mouse.down();
      if (delta) await page.mouse.move(x + delta, y);
      if (order === 'return') await page.mouse.move(x, y);
      if (order === 'left' || order === 'right') await page.mouse.down({button: 'right'});
      if (order === 'right') await page.mouse.up({button: 'right'});
      await expect(editor).toHaveValue('');
      await page.mouse.up();
      if (order === 'left') await page.mouse.up({button: 'right'});
      await expect(editor).toHaveValue(expected ?? '');
      if (!expected) await expect(page.locator('main canvas')).toHaveCount(0);
      await expect(body).toHaveAttribute('data-progress', '0');
      await page.getByRole('button', {name: '신고'}).click();
      await expect(body).toHaveAttribute('data-menu', String(++menus));
    }
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T17/T19: holding still in the embedded player and losing the detected face', async () => {
  const context = await open('');
  try {
    const page = context.pages()[0];
    await mockEmptyImage(page);
    await page.goto('https://zeta-ai.io/ko/zeta-labs');
    const player = page.frameLocator('iframe');
    const editor = player.locator('textarea'), button = player.getByRole('button', toggle);
    await button.click({modifiers: ['Shift']});
    const cheek = player.locator('[data-zone="left"]');
    await expect(cheek).toBeVisible();
    const box = await cheek.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.click(x, y);
    await expect(editor).toHaveValue(action);
    await editor.fill('');
    await page.mouse.click(x, y, {delay: 1000});
    await expect(editor).toHaveValue(action);
    await editor.fill('');
    await player.locator('main img').evaluate(img => { img.src = 'https://assets-labs.zeta-ai.io/assets/empty.png'; });
    await expect(button).toHaveAttribute('aria-description', '얼굴을 찾지 못했어요.');
    await expect(cheek).toHaveCount(0);
    await page.mouse.click(x, y);
    await expect(editor).toHaveValue('');
    await expect(player.locator('main canvas')).toHaveCount(0);
  } finally { await context.close(); }
});

test('T42: small cheeks use a proportional threshold and disabling cancels a drag', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea'), button = page.getByRole('button', toggle);
    const box = await page.locator('[data-zone="left"]').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const diameter = Math.min(box.width, box.height);
    expect(diameter).toBeGreaterThan(8);
    expect(diameter).toBeLessThan(16);
    for (const [delta, disable] of [[2, false], [4, false], [4, true]]) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + delta, y);
      if (disable) {
        await expect(page.locator('main canvas')).toBeVisible();
        await button.press('Space');
        await expect(button).toHaveAttribute('aria-pressed', 'false');
        await expect(page.locator('main canvas')).toHaveCount(0);
      }
      await page.mouse.up();
    }
    await expect(editor).toHaveValue(action + '\n' + pullAction);
    await expect(button).toBeEnabled();
    await button.press('Space');
    await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    await page.mouse.click(x, y);
    await expect(editor).toHaveValue([action, pullAction, action].join('\n'));
  } finally { await context.close(); }
});

test('T28/T40: cancellation, composition and scene replacement leave the next gesture usable', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea');
    const box = await page.locator('[data-zone="right"]').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await editor.fill('원문');
    await editor.dispatchEvent('compositionstart');
    await page.mouse.click(x, y);
    await editor.dispatchEvent('compositionend');
    await expect(page.locator('[data-zeta-official-touch] output[role="status"]')).toContainText('글자 입력');
    await expect(editor).toHaveValue('원문');
    for (const cancel of [
      () => page.mouse.move(10, 10),
      () => page.keyboard.press('Escape'),
      () => page.evaluate(() => window.dispatchEvent(new Event('blur'))),
      () => page.locator('#line').evaluate(line => {
        line.firstChild.data = '다른 장면';
        line.firstChild.data = '첫 장면';
      }),
      () => page.evaluate(() => history.pushState({}, '', '/ko/vn/rooms/new'))
    ]) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 7, y);
      await expect(page.locator('main canvas')).toBeVisible();
      await cancel();
      await page.mouse.up();
      await expect(page.locator('main canvas')).toHaveCount(0);
      await expect(editor).toHaveValue('원문');
    }
    await expect(page.getByRole('button', toggle)).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    await page.mouse.click(x, y);
    await expect(editor).toHaveValue('원문\n' + action);
    await page.locator('#line').evaluate(line => line.textContent = '다음 장면');
    await expect(page.locator('main canvas')).toHaveCount(0);
    await expect(editor).toHaveValue('원문\n' + action);
  } finally { await context.close(); }
});

for (const embedded of [false, true]) test('T40: leaving the viewport cancels capture, embedded=' + embedded, async () => {
  const context = await open('');
  try {
    const page = context.pages()[0];
    await page.goto(embedded ? 'https://zeta-ai.io/ko/zeta-labs' : room);
    const player = embedded ? page.frameLocator('iframe') : page;
    const editor = player.locator('textarea');
    const button = player.getByRole('button', toggle);
    await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    await button.click({modifiers: ['Shift']});
    const cheek = player.locator('[data-zone="left"]');
    await expect(cheek).toBeVisible();
    const box = await cheek.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    // Wait for the player frame to receive the pointer before testing its exit.
    await page.mouse.move(x, y, {steps: 4});
    await expect(cheek).toHaveAttribute('aria-label', /호버$/);
    await page.mouse.down();
    await page.mouse.move(x + 4, y);
    await expect(player.locator('main canvas')).toBeVisible();
    // In the embedded case the mouse stays inside the outer page.
    await page.mouse.move(embedded ? 3 : -40, y);
    await expect(player.locator('main canvas')).toHaveCount(0, {timeout: 1500});
    await page.mouse.move(x, y);
    await page.mouse.up();
    await expect(editor).toHaveValue('');
    await page.mouse.click(x, y);
    await expect(editor).toHaveValue(action);
  } finally { await context.close(); }
});

test('FR-07: packaged hover respects a passive foreground and preserves page styles', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const box = await page.locator('[data-zone="left"]').boundingBox();
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(0);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const hand = page.locator('[data-hand]');
    await expect(hand).toBeVisible();
    await page.locator('main img').evaluate(img => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('#foreground {pointer-events:none}');
      document.adoptedStyleSheets.push(sheet);
      const layer = img.cloneNode();
      layer.id = 'foreground';
      layer.alt = '앞 인물';
      layer.style.cssText = 'position:fixed;left:8px;top:-110px;object-fit:contain;background:black;z-index:50';
      img.after(layer);
    });
    const layer = page.locator('#foreground');
    await expect(hand).toHaveCount(0);
    await expect(layer).toHaveCSS('pointer-events', 'none');
    // A stronger inline rule makes the visual order uncertain. Stay inactive.
    await layer.evaluate(el => el.style.setProperty('pointer-events', 'none', 'important'));
    await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(hand).toHaveCount(0);
    expect(await layer.evaluate(el => el.style.getPropertyPriority('pointer-events'))).toBe('important');
    expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(1);
    await layer.evaluate(el => el.remove());
    await expect(hand).toBeVisible();
  } finally { await context.close(); }
});

test('FR-07: transparent decoration cannot block an exposed cheek', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const cheeks = page.locator('[data-zone="left"]');
    const box = await cheeks.first().boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.locator('main img').evaluate(img => {
      Object.assign(img.style, {position: 'relative', zIndex: '51'});
      const behind = img.cloneNode();
      behind.alt = '뒤 인물';
      behind.style.cssText = 'position:fixed;left:8px;top:-110px;object-fit:contain;z-index:50;pointer-events:none';
      img.after(behind);
      const decor = img.cloneNode();
      decor.id = 'decor';
      decor.alt = '';
      decor.style.cssText = 'position:fixed;inset:0;z-index:100;opacity:0;pointer-events:none';
      document.body.prepend(decor);
    });
    await expect(cheeks).toHaveCount(2);
    const decor = page.locator('#decor');
    for (const count of [1, 2, 3]) {
      if (count === 2) await decor.evaluate(el => el.removeAttribute('alt'));
      if (count === 3) await decor.evaluate(el => el.remove());
      await page.mouse.click(x, y);
      await expect(page.locator('textarea')).toHaveValue(action);
      await page.locator('textarea').fill('');
      await expect(page.locator('[data-hand]')).toBeVisible();
    }
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

test('FR-07: a single passive sprite must expose the cheek on press and release', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const actor = page.locator('main img');
    const box = await page.locator('[data-zone="left"]').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await actor.evaluate(img => { img.style.pointerEvents = 'none'; });
    await page.mouse.move(x, y);
    await expect(page.locator('[data-hand]')).toBeVisible();
    await page.mouse.down();
    expect(await page.evaluate(() => window.lastPress.defaultPrevented)).toBe(true);
    await actor.evaluate(img => { img.style.clipPath = 'inset(40% 0 0 0)'; });
    await page.mouse.up();
    await page.mouse.click(x, y);
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('[data-hand]')).toHaveCount(0);
    await actor.evaluate(img => { img.style.clipPath = 'none'; });
    await expect(page.locator('[data-hand]')).toBeVisible();
    await page.mouse.click(x, y);
    await expect(page.locator('textarea')).toHaveValue(action);
    await expect(actor).toHaveCSS('pointer-events', 'none');
  } finally { await context.close(); }
});

for (const [cover, back, front] of [
  ['menu', 'auto', 'auto'],
  ['actor', 'auto', 'auto'], ['actor', 'auto', 'none'],
  ['actor', 'none', 'auto'], ['actor', 'none', 'none']
]) test(`FR-07: occlusion by ${cover}, pointer-events back=${back} front=${front}`, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const body = page.locator('body');
    const cheeks = page.locator('[data-zone="left"]');
    const box = await cheeks.first().boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.locator('main img').evaluate((img, {cover, back, front, x, y}) => {
      img.style.pointerEvents = back;
      const layer = cover === 'actor' ? img.cloneNode() : document.createElement('div');
      if (cover === 'actor') {
        // The front image covers the back cheek, but its own face is higher.
        layer.alt = '앞 인물';
        layer.style.cssText = 'object-fit:contain;left:8px;top:-110px;background:black';
      } else {
        layer.role = 'menu';
        layer.innerHTML = '<div role="menuitem" tabindex="0">설정</div>';
        layer.style.cssText = 'left:' + (x - 3) + 'px;top:' + (y - 3) + 'px;background:white';
      }
      layer.id = 'cover';
      Object.assign(layer.style, {position: 'fixed', zIndex: '50', pointerEvents: front, transform: 'translateX(-100%)'});
      document.body.dataset.coverClicks = '0';
      layer.addEventListener('click', () => document.body.dataset.coverClicks++);
      img.after(layer);
    }, {cover, back, front, x, y});
    if (cover === 'actor') await expect(cheeks).toHaveCount(2);
    const layer = page.locator('#cover');
    await page.mouse.move(x, y);
    await expect(page.locator('[data-hand]')).toBeVisible();
    await page.mouse.down();
    expect(await page.evaluate(() => window.lastPress.defaultPrevented)).toBe(true);
    await layer.evaluate(el => { el.style.transform = 'none'; });
    const rect = await layer.boundingBox();
    expect(x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height).toBe(true);
    await page.mouse.up();
    await page.mouse.click(x, y);
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(body).toHaveAttribute('data-cover-clicks', front === 'none' ? '0' : '1');
    await expect(page.locator('[data-hand]')).toHaveCount(0);
    expect(await layer.evaluate((el, {x, y}) => el.contains(document.elementFromPoint(x, y)), {x, y})).toBe(front === 'auto');
    await layer.evaluate(el => { el.style.transform = 'translateX(-100%)'; });
    await expect(page.locator('[data-hand]')).toBeVisible();
    await page.mouse.click(x, y);
    await expect(page.locator('textarea')).toHaveValue(action);
    if (cover === 'actor' && back === 'auto' && front === 'none') {
      await page.locator('textarea').fill('');
      // Changing the stacking order alone must expose the cheek again.
      await layer.evaluate(el => { el.style.transform = 'none'; });
      await expect(page.locator('[data-hand]')).toHaveCount(0);
      await page.locator('main img').first().evaluate(el => {
        Object.assign(el.style, {position: 'relative', zIndex: '51'});
      });
      await expect(page.locator('[data-hand]')).toBeVisible();
      await page.mouse.click(x, y);
      await expect(page.locator('textarea')).toHaveValue(action);
    }
  } finally { await context.close(); }
});

test('FR-01/07: non-speaker is pinned and ambiguous or covered cheeks are ignored', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const body = page.locator('body');
    await page.setViewportSize({width: 800, height: 600});
    await page.locator('main img').evaluate(img => {
      img.width = 380;
      img.height = 420;
      const other = img.cloneNode();
      other.alt = '둘째';
      img.after(other);
    });
    const cheeks = page.locator('[data-zone="left"]');
    await expect(cheeks).toHaveCount(2);
    const box = await cheeks.last().boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 3, y);
    await expect(page.locator('img[alt="둘째"] + canvas')).toBeVisible();
    await page.mouse.up();
    await expect(page.locator('textarea')).toHaveValue(secondPull);
    await expect(page.locator('main canvas')).toHaveCount(0);
    await page.locator('textarea').fill('');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.locator('main img').last().evaluate(img => img.replaceWith(img.cloneNode()));
    await page.mouse.up();
    await page.getByRole('button', {name: '신고'}).evaluate((button, {x,y}) => {
      button.style.cssText = 'position:fixed;left:' + (x-10) + 'px;top:' + (y-10) + 'px';
    }, {x,y});
    await page.mouse.click(x, y);
    await expect(body).toHaveAttribute('data-menu', '1');
    await page.locator('main img').evaluateAll(images => {
      for (const img of images) img.style.cssText += ';position:fixed;top:0;left:0';
    });
    // Image replacement can temporarily remove a marker. Check both in the same frame.
    await expect.poll(() => cheeks.evaluateAll(markers => {
      if (markers.length !== 2) return false;
      const [a, b] = markers.map(marker => marker.getBoundingClientRect());
      return a.width > 0 && a.height > 0 && a.x === b.x && a.y === b.y &&
        a.width === b.width && a.height === b.height;
    })).toBe(true);
    const overlap = await cheeks.first().boundingBox();
    await page.mouse.click(overlap.x + overlap.width / 2, overlap.y + overlap.height / 2);
    await expect(page.locator('textarea')).toHaveValue('');
  } finally { await context.close(); }
});

async function reactionScene(context) {
  const page = await prepareCheeks(context);
  const image = page.locator('main img');
  await image.evaluate(img => {
    img.width = 1800;
    img.height = 1680;
    img.style.objectPosition = '0% 50%';
  });
  const left = page.locator('[data-zone="left"]');
  await expect.poll(async () => (await left.boundingBox()).width).toBeGreaterThan(24);
  const center = async zone => {
    const box = await page.locator('[data-zone="' + zone + '"]').boundingBox();
    return {x: box.x + box.width / 2, y: box.y + box.height / 2};
  };
  const a = await center('left'), b = await center('right');
  await page.getByRole('button', toggle).click({modifiers: ['Shift']});
  await page.addStyleTag({content: 'body {background:#848394}'});
  return {page, image, canvas: page.locator('main canvas'), a, b};
}

// Compare screenshots in the test page. The extension never reads the source pixels.
async function changes(page, before, after, clip, patch, gazeAxis = null) {
  return page.evaluate(async ({images, clip, patch, gazeAxis}) => {
    const [a, b] = await Promise.all(images.map(async data => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data;
    }));
    const scale = devicePixelRatio;
    const rowWidth = Math.round(clip.width * scale);
    let inside = 0, outside = 0, firstOutside;
    for (let i = 0; i < a.length; i += 4) {
      if ([0, 1, 2].every(c => Math.abs(a[i + c] - b[i + c]) <= 2)) continue;
      const x = clip.x + (i / 4) % rowWidth / scale;
      const y = clip.y + Math.floor(i / 4 / rowWidth) / scale;
      if (x >= patch.x && x < patch.x + patch.width && y >= patch.y && y < patch.y + patch.height) inside++;
      else {
        outside++;
        firstOutside ??= {x, y};
      }
    }
    if (!gazeAxis) return {inside, outside, ...(firstOutside && {firstOutside})};
    // Match a 9x3 texture sample at each iris against the original along the
    // requested axis. An inverted direction or a static overlay must fail.
    const offsets = [[86, 70], [142, 65]].map(([x, y]) => {
      let offset = 0, best = Infinity;
      for (let step = -3; step <= 3; step++) {
        const delta = step * (gazeAxis === 'x' ? 1 : rowWidth) * 4;
        let error = 0;
        for (let j = y - 1; j <= y + 1; j++) for (let i = x - 4; i <= x + 4; i++) {
          const index = (j * rowWidth + i) * 4;
          for (let c = 0; c < 3; c++) error += Math.abs(b[index + c] - a[index + c - delta]);
        }
        if (error < best) { best = error; offset = step; }
      }
      return offset;
    });
    return {inside, outside, offsets};
  }, {images: [before, after].map(bytes => bytes.toString('base64')), clip, patch, gazeAxis});
}

test('T27: only the selected cheek moves, follows its image and returns to the original', async ({}, info) => {
  const context = await open('');
  try {
    const {page, image, canvas, a, b} = await reactionScene(context);
    const body = page.locator('body');
    const clip = {x: Math.floor(a.x) - 80, y: Math.floor(a.y) - 80, width: 220, height: 160};
    const capture = name => page.screenshot({clip, path: info.outputPath(name + '.png')});
    const before = await capture('before');
    await page.mouse.move(a.x, a.y);
    await page.locator('[data-hand]').evaluate(hand => hand.style.opacity = '0');
    await page.mouse.down();
    await page.mouse.move(a.x + 12, a.y);
    await expect(canvas).toBeVisible({timeout: 2500});
    const patch = await canvas.boundingBox();
    expect(patch.x + patch.width).toBeLessThan(b.x);
    expect(await image.evaluate(img => img.style.maskImage)).toContain('gradient');
    const diff = await changes(page, before, await capture('pull'), clip, patch);
    expect(diff.inside).toBeGreaterThan(10);
    expect(diff.outside).toBe(0);
    await image.evaluate(img => img.style.transform = 'translateX(2px)');
    await expect.poll(async () => (await canvas.boundingBox())?.x).toBe(patch.x + 2);
    await image.evaluate(img => img.style.transform = '');
    await page.mouse.up();
    await expect(page.locator('textarea')).toHaveValue(pullAction);
    await expect(canvas).toHaveCount(0);
    expect(await image.evaluate(img => img.style.maskImage)).toBe('');
    expect(await changes(page, before, await capture('restored'), clip, patch)).toEqual({inside: 0, outside: 0});
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        // Moving to the second cheek can paint gaze before pointerdown.
        const canvas = document.querySelector('main canvas:not([data-zeta-gaze])');
        if (canvas) {
          document.body.dataset.poke = String(canvas.getBoundingClientRect().x);
          observer.disconnect();
        }
      });
      observer.observe(document.querySelector('main'), {childList: true});
    });
    await page.mouse.click(b.x, b.y);
    await expect(page.locator('textarea')).toHaveValue(pullAction + '\n' + action);
    await expect(body).toHaveAttribute('data-poke', /.+/);
    expect(Number(await body.getAttribute('data-poke'))).toBeGreaterThan(a.x);
    await expect(canvas).toHaveCount(0);
    await expect(body).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

test('T27: a partially clipped cheek stays inside its static container during a pull', async ({}, info) => {
  const context = await open('');
  try {
    const {page, image, canvas, a} = await reactionScene(context);
    const edge = Math.floor(a.x) + 4;
    const clip = {x: edge - 80, y: Math.floor(a.y) - 60, width: 160, height: 120};
    await image.evaluate((img, edge) => {
      const frame = document.createElement('div');
      frame.style.overflow = 'hidden';
      img.before(frame);
      frame.append(img);
      frame.style.width = (edge - frame.getBoundingClientRect().left) + 'px';
    }, edge);
    const before = await page.screenshot({clip});
    await page.mouse.move(a.x, a.y);
    await page.locator('[data-hand]').evaluate(hand => hand.style.opacity = '0');
    await page.mouse.down();
    await page.mouse.move(a.x - 10, a.y);
    await expect(canvas).toBeVisible();
    const pulled = await page.screenshot({clip, path: info.outputPath('clipped.png')});
    const diff = await changes(page, before, pulled, clip, {...clip, width: 80});
    expect(diff.inside).toBeGreaterThan(10);
    expect(diff.outside).toBe(0);
    await image.evaluate(async img => {
      img.parentElement.style.overflow = 'visible';
      await new Promise(requestAnimationFrame);
    });
    await expect(canvas).toBeVisible();
    const revealed = {x: edge, y: Math.floor(a.y) - 10, width: 6, height: 20};
    const exposed = await changes(page, before, await page.screenshot({clip}), clip, revealed);
    expect(exposed.inside).toBeGreaterThan(10);
    await page.mouse.up();
    await expect(page.locator('textarea')).toHaveValue(pullAction);
    await expect(canvas).toHaveCount(0);
    expect(await image.evaluate(img => img.style.maskImage)).toBe('');
  } finally { await context.close(); }
});

test('T27: a cheek crossing a rounded corner matches native overflow clipping', async ({}, info) => {
  const context = await open('');
  try {
    const {page, image, canvas, a} = await reactionScene(context);
    const right = Math.floor(a.x) + 14, bottom = Math.floor(a.y) + 14;
    const clip = {x: right - 80, y: bottom - 74, width: 160, height: 120};
    await image.evaluate((img, {right, bottom}) => {
      const frame = document.createElement('div');
      frame.style.cssText = 'overflow:hidden;border-bottom-right-radius:36px';
      img.before(frame);
      frame.append(img);
      const box = frame.getBoundingClientRect();
      frame.style.width = (right - box.left) + 'px';
      frame.style.height = (bottom - box.top) + 'px';
    }, {right, bottom});
    const capture = name => page.screenshot({clip, path: info.outputPath(name + '.png')});
    const before = await capture('before');
    await page.mouse.move(a.x, a.y);
    await page.locator('[data-hand]').evaluate(hand => hand.style.opacity = '0');
    await page.mouse.down();
    await page.mouse.move(a.x - 10, a.y);
    await expect(canvas).toBeVisible();
    const pulled = await capture('rounded');
    const cheek = {x: right - 30, y: bottom - 28, width: 14, height: 14};
    expect((await changes(page, before, pulled, clip, cheek)).inside).toBeGreaterThan(10);
    // With the frame as the containing block, Chromium clips both layers itself.
    const positionFrame = position => image.evaluate(async (img, position) => {
      img.parentElement.style.position = position;
      await new Promise(requestAnimationFrame);
    }, position);
    await positionFrame('relative');
    await expect(canvas).toBeVisible();
    const native = await capture('native');
    expect(await changes(page, pulled, native, clip, clip)).toEqual({inside: 0, outside: 0});
    await positionFrame('static');
    expect(await changes(page, native, await capture('static'), clip, clip)).toEqual({inside: 0, outside: 0});
    await page.mouse.up();
    await expect(page.locator('textarea')).toHaveValue(pullAction);
    await expect(canvas).toHaveCount(0);
    expect(await image.evaluate(img => img.parentElement.childElementCount)).toBe(1);
    expect(await image.evaluate(img => img.style.maskImage)).toBe('');
    expect(await changes(page, before, await capture('restored'), clip, clip)).toEqual({inside: 0, outside: 0});
  } finally { await context.close(); }
});

for (const [software, scale] of [[false, 1], [true, 1], [true, 1.25], [true, 2]])
test(`T27: translucent sprite has no doubled patch or mesh seams, software=${software}, scale=${scale}`, async ({}, info) => {
  const context = await open('', extension, scale, software ? ['--disable-gpu'] : []);
  try {
    const page = context.pages()[0];
    await page.setContent('<body style="background:black"><img style="object-fit:contain"></body>');
    await page.addScriptTag({path: 'src/zeta/official-touch-math.js'});
    await page.addScriptTag({path: 'src/zeta/official-cheek.js'});
    await page.addScriptTag({path: 'src/zeta/official-touch-surface.js'});
    await page.addScriptTag({path: 'src/zeta/official-cheek-view.js'});
    await page.evaluate(async () => {
      const image = document.querySelector('img');
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">' +
        '<rect width="200" height="200" fill="white" opacity=".5"/></svg>';
      image.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
      await image.decode();
    });
    const clip = {x: 70, y: 70, width: 80, height: 80};
    const before = await page.screenshot({clip});
    await page.evaluate(() => {
      const image = document.querySelector('img');
      const zone = {x: 108, y: 108, rx: 26, ry: 24, faceWidth: 200, source: {x: 8, y: 8, width: 200, height: 200}};
      const token = Symbol();
      const view = ZetaOfficialCheekView.createCheekView({
        openSurface: frame => frame.token === token ? ZetaOfficialTouchSurface.openSurface({image, zone: frame.zone}) : null
      });
      view.prepare({generation: 1, token, zone, valid: () => true, painted() {}, stop: () => view.reset(1)});
      view.present({generation: 1, zone, dx: 16, dy: 10});
    });
    await expect(page.locator('canvas')).toBeVisible({timeout: 2000});
    for (const [name, transform, marginLeft, parent = ''] of [
      ['translucent', '', ''], ['transform', 'translateX(.5px)', ''],
      ['margin', '', '.375px'], ['vertical', 'translateY(-.5px)', ''],
      ['parent', '', '', 'translateX(.5px)']
    ]) {
      await page.locator('img').evaluate(async (img, {transform, marginLeft, parent}) => {
        Object.assign(img.style, {transform, marginLeft});
        img.parentElement.style.transform = parent;
        await new Promise(requestAnimationFrame);
      }, {transform, marginLeft, parent});
      await expect(page.locator('canvas')).toBeVisible({timeout: 2000});
      const after = await page.screenshot({clip, path: info.outputPath(name + '.png')});
      expect.soft(await changes(page, before, after, clip, clip), name).toEqual({inside: 0, outside: 0});
    }
  } finally { await context.close(); }
});

test('T28/T40/T42: small cheeks, cancellation, page styles and re-grabbing', async () => {
  const context = await open('', extension, 2);
  try {
    const page = await prepareCheeks(context);
    const image = page.locator('main img'), canvas = page.locator('main canvas');
    const box = await page.locator('[data-zone="left"]').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const pull = async () => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 4, y);
      await expect(canvas).toBeVisible({timeout: 2000});
    };
    await pull();
    await page.mouse.up();
    await page.mouse.down();
    await expect(canvas).toBeVisible({timeout: 1000});
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(canvas).toHaveCount(0);
    expect(await image.evaluate(img => img.style.maskImage)).toBe('');
    await pull();
    await page.mouse.move(x + 50, y);
    await page.mouse.up();
    await expect(canvas).toHaveCount(0);
    await pull();
    await image.evaluate(img => img.style.maskImage = 'linear-gradient(black, black)');
    await expect(canvas).toHaveCount(0);
    await page.mouse.up();
    await page.mouse.click(x, y);
    expect(await image.evaluate(img => img.style.maskImage)).toContain('linear-gradient');
    await expect(page.locator('textarea')).toHaveValue(pullAction);
    await image.evaluate(img => img.style.maskImage = '');
    await pull();
    const button = page.getByRole('button', toggle);
    await button.press('Space');
    await expect(canvas).toHaveCount(0);
    await page.mouse.up();
    expect(await image.evaluate(img => img.style.maskImage)).toBe('');
    await expect(button).toBeEnabled();
    await button.press('Space');
    await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    await page.mouse.click(x, y);
    await expect(page.locator('textarea')).toHaveValue(pullAction + '\n' + action);
    await expect(canvas).toHaveCount(0);
  } finally { await context.close(); }
});

for (const part of ['hair', 'left'])
test('FR-13: replacing a line or image during recovery preserves the draft on ' + part, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const body = page.locator('body'), editor = page.locator('textarea');
    const marker = page.locator('[data-zone="' + part + '"]');
    const expected = '원문\n' + (part === 'hair' ? hairAction : action);
    for (const delay of [10, 100]) {
      for (const replaceImage of [false, true]) {
        await editor.fill(delay === 10 ? expected : '원문');
        // A replaced sprite can still have its predecessor's debug marker for one frame.
        await page.mouse.move(0, 0);
        await expect(marker).not.toHaveAttribute('aria-label', /호버$/);
        await expect(marker).toBeVisible();
        const box = await marker.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await expect(marker).toHaveAttribute('aria-label', /호버$/);
        await page.evaluate(({delay, replaceImage}) => {
          const log = document.body.dataset;
          delete log.replaced;
          window.addEventListener('pointerup', () => {
            setTimeout(() => {
              const image = document.querySelector('main img');
              const shown = !!document.querySelector('main canvas') && !!image.style.maskImage;
              if (replaceImage) {
                const next = image.cloneNode();
                next.style.maskImage = '';
                image.replaceWith(next);
              } else document.querySelector('#line').textContent += '!';
              requestAnimationFrame(() => {
                log.replaced = JSON.stringify({shown, cleared: !image.style.maskImage && !document.querySelector('main canvas')});
              });
            }, delay);
          }, {capture: true, once: true});
        }, {delay, replaceImage});
        await page.mouse.down();
        if (part === 'hair') {
          await page.mouse.move(box.x + box.width / 2 + 8, box.y + box.height / 2);
          await expect(page.locator('main canvas')).toBeVisible();
        }
        await page.mouse.up();
        await expect(body).toHaveAttribute('data-replaced', JSON.stringify({shown: true, cleared: true}), {timeout: 2000});
        await expect(editor).toHaveValue(expected);
      }
    }
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

for (const prefixed of [false, true])
test('T27: mesh movement and draw failure recovery, prefixed masks=' + prefixed, async () => {
  const context = await open('');
  try {
    const page = context.pages()[0];
    await page.setContent('<body><img style="object-fit:contain"></body>');
    await page.addScriptTag({path: 'src/zeta/official-touch-math.js'});
    await page.addScriptTag({path: 'src/zeta/official-cheek.js'});
    // Reproduce Chrome 116 computed styles in this standalone renderer fixture.
    // Chromium still implements -webkit-mask-image, so painting and cleanup are real.
    if (prefixed) await page.evaluate(() => {
      const supports = CSS.supports.bind(CSS);
      CSS.supports = (key, value) => key !== 'mask-mode' && supports(key, value);
      const computed = window.getComputedStyle;
      window.getComputedStyle = el => new Proxy(computed(el), {
        get(style, key) {
          if (key === 'zoom' && el === document.documentElement) return '2';
          if (key === 'webkitMaskComposite') return 'source-over';
          if (key === 'getPropertyValue') return name => name.startsWith('mask-') ? '' : style.getPropertyValue(name);
          if (typeof key === 'string' && key.startsWith('mask')) return undefined;
          return style[key];
        }
      });
    });
    await page.addScriptTag({path: 'src/zeta/official-touch-surface.js'});
    await page.addScriptTag({path: 'src/zeta/official-cheek-view.js'});
    const result = await page.evaluate(async () => {
      const image = document.querySelector('img');
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">' +
        '<circle cx="100" cy="100" r="3" fill="black"/></svg>';
      image.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
      await image.decode();
      const zone = {part: 'left', x: 108, y: 108, rx: 26, ry: 24, faceWidth: 200,
        source: {x: 8, y: 8, width: 200, height: 200}};
      const target = {token: Symbol(), zone};
      const actions = [];
      const session = ZetaOfficialCheek.createCheekSession({
        ...ZetaOfficialCheekView.createCheekView({
          openSurface: frame => frame.token === target.token ? ZetaOfficialTouchSurface.openSurface({image, zone: frame.zone}) : null
        }),
        begin: () => ({
          valid: () => true, cancel() {}, commit: action => actions.push(action),
          watchView: () => ({valid: () => true, dispose() {}})
        })
      });
      const start = {id: 1, x: 108, y: 108}, end = {...start, x: 128};
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const clean = () => !image.style.webkitMaskImage && !document.querySelector('canvas');
      session.down(start, target);
      session.move(end);
      await frame();
      const canvas = document.querySelector('canvas');
      if (!image.style.webkitMaskImage) throw new Error('Missing portrait mask');
      // Only the synthetic same-origin dot has readable pixels.
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let mass = 0, moment = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        mass += pixels[i];
        moment += pixels[i] * (Math.floor(i / 4) % canvas.width + .5);
      }
      const rect = canvas.getBoundingClientRect();
      const shift = rect.left + moment / mass * rect.width / canvas.width - start.x;
      const original = CanvasRenderingContext2D.prototype.drawImage;
      const fail = () => { throw new Error('Test drawing failure'); };
      CanvasRenderingContext2D.prototype.drawImage = fail;
      session.move(start);
      await frame();
      const cancelled = clean();
      session.up(start, target);
      CanvasRenderingContext2D.prototype.drawImage = original;
      session.down(start, target);
      session.up(start, target);
      CanvasRenderingContext2D.prototype.drawImage = fail;
      await frame();
      CanvasRenderingContext2D.prototype.drawImage = original;
      return {shift, actions, cancelled, restored: clean()};
    });
    expect(result.shift).toBeGreaterThan(9);
    expect(result.shift).toBeLessThan(11);
    expect(result.actions).toEqual(['M9']);
    expect(result.cancelled && result.restored).toBe(true);
  } finally { await context.close(); }
});

test('M2: packaged strokes, cheek clicks and pulls write in order', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = await cheekCenter(page, 'hair'), left = await cheekCenter(page, 'left');
    const editor = page.locator('textarea');
    await page.mouse.move(hair.x, hair.y);
    await page.mouse.down();
    await page.mouse.move(hair.x + 8, hair.y);
    await page.mouse.up();
    await expect(editor).toHaveValue(hairAction);
    await expect(page.locator('main canvas')).toHaveCount(0);
    await page.mouse.click(left.x, left.y);
    await expect(editor).toHaveValue(hairAction + '\n' + action);
    await page.mouse.move(left.x, left.y);
    await page.mouse.down();
    await page.mouse.move(left.x + 8, left.y);
    await page.mouse.move(left.x, left.y);
    await page.mouse.up();
    await expect(editor).toHaveValue([hairAction, action, pullAction].join('\n'));
  } finally { await context.close(); }
});

test('M2: hair and cheek share a single patch and independent release actions', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = await cheekCenter(page, 'hair'), left = await cheekCenter(page, 'left');
    const canvas = page.locator('main canvas'), body = page.locator('body');
    const editor = page.locator('textarea');
    await editor.fill('원문');
    await page.evaluate(() => {
      window.layers = 0;
      new MutationObserver(() => {
        window.layers = Math.max(window.layers, document.querySelectorAll('main canvas').length);
      }).observe(document.querySelector('main'), {childList: true, subtree: true});
    });
    await page.mouse.move(hair.x, hair.y);
    await page.mouse.down();
    await page.mouse.move(hair.x + 8, hair.y);
    await expect(canvas).toBeVisible();
    const patch = await canvas.boundingBox();
    expect(patch.y + patch.height).toBeLessThan(left.y);
    await page.mouse.up();
    await page.mouse.click(left.x, left.y);
    await page.mouse.click(hair.x, hair.y);
    await expect(editor).toHaveValue(['원문', hairAction, action].join('\n'));
    await expect(canvas).toHaveCount(0);
    expect(await page.evaluate(() => window.layers)).toBe(1);
    await expect(page.locator('main img')).toHaveCSS('mask-image', 'none');
    await expect(body).toHaveAttribute('data-progress', '0');
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('M2 T07: outside release preserves native clicks, both chord orders consume only the primary click', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = await cheekCenter(page, 'hair'), left = await cheekCenter(page, 'left');
    const body = page.locator('body'), button = page.getByRole('button', toggle);
    const img = page.locator('main img');
    await img.evaluate(el => { el.draggable = false; });
    const start = {x: Math.floor(hair.x) + .625, y: Math.floor(hair.y) + .625};
    async function release(order) {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(left.x, left.y);
      if (order) await page.mouse.down({button: 'right'});
      if (order === 'right') await page.mouse.up({button: 'right'});
      await page.mouse.up();
      if (order === 'left') await page.mouse.up({button: 'right'});
    }
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await release();
    await expect(body).toHaveAttribute('data-progress', '1');
    await button.click();
    await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    await release();
    await expect(body).toHaveAttribute('data-progress', '2');
    let menus = 0;
    for (const order of ['left', 'right']) {
      await release(order);
      await expect(body).toHaveAttribute('data-progress', '2');
      await page.getByRole('button', {name: '신고'}).click();
      await expect(body).toHaveAttribute('data-menu', String(++menus));
    }
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('main canvas')).toHaveCount(0);
  } finally { await context.close(); }
});

test('M2 T07: a passive foreground portrait owns the stroke over a draggable image', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'hair');
    const editor = page.locator('textarea'), body = page.locator('body');
    const button = page.getByRole('button', toggle);
    await page.locator('main img').evaluate(front => {
      const back = front.cloneNode();
      back.alt = '뒤 인물';
      back.style.cssText = 'position:fixed;left:180px;top:8px;object-fit:contain;z-index:1';
      front.before(back);
      Object.assign(front.style, {position: 'relative', pointerEvents: 'none', zIndex: 2});
      back.addEventListener('click', () => document.body.dataset.progress++);
      back.addEventListener('dragstart', event => {
        setTimeout(() => { document.body.dataset.blocked = String(event.defaultPrevented); }, 0);
      });
    });
    await expect(page.locator('[data-zone="hair"]')).toHaveCount(2);
    async function drag(startY, handled) {
      await body.evaluate(el => { delete el.dataset.blocked; });
      await page.mouse.move(x, startY);
      if (handled) await expect(page.locator('[data-hand]')).toBeVisible();
      await page.mouse.down();
      await page.mouse.move(x + 10, startY, {steps: 5});
      await page.mouse.move(x + 12, startY);
      await expect(body).toHaveAttribute('data-blocked', String(handled), {timeout: 2000});
      if (handled) await expect(page.locator('img[alt="인물"] + canvas')).toBeVisible();
      await page.mouse.up();
    }
    await drag(y, true);
    await expect(editor).toHaveValue(hairAction);
    await expect(body).toHaveAttribute('data-progress', '0');
    await expect(page.locator('main canvas')).toHaveCount(0);
    await editor.fill('');
    await drag(600, false);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await drag(y, false);
    await expect(editor).toHaveValue('');
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('M2 T07: page capture on a sibling preserves only native outside clicks', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = await cheekCenter(page, 'hair'), left = await cheekCenter(page, 'left');
    const body = page.locator('body'), button = page.getByRole('button', toggle);
    const image = page.locator('main img');
    await image.evaluate(img => {
      const layer = document.createElement('div');
      img.after(layer);
      img.addEventListener('pointerdown', e => layer.setPointerCapture(e.pointerId));
      layer.addEventListener('gotpointercapture', () => { document.body.dataset.captured = 'yes'; });
      layer.addEventListener('click', () => document.body.dataset.progress++);
    });
    async function drag(end) {
      await page.locator('textarea').fill('');
      await body.evaluate(el => {
        el.dataset.progress = '0';
        delete el.dataset.captured;
      });
      await page.mouse.move(hair.x, hair.y);
      await page.mouse.down();
      await page.mouse.move(hair.x + 9, hair.y, {steps: 3});
      await page.mouse.move(end.x, end.y);
      await page.mouse.up();
      await expect(body).toHaveAttribute('data-captured', 'yes');
      return body.getAttribute('data-progress');
    }
    for (const draggable of [true, false]) {
      await image.evaluate((el, value) => { el.draggable = value; }, draggable);
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      const baseline = await drag(left);
      expect(baseline).toBe(draggable ? '0' : '1');
      await button.click();
      await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
      expect(await drag(left)).toBe(baseline);
      await expect(page.locator('textarea')).toHaveValue('');
      expect(await drag(hair)).toBe('0');
      await expect(page.locator('textarea')).toHaveValue(hairAction);
    }
    await page.getByRole('button', {name: '신고'}).click();
    await expect(body).toHaveAttribute('data-menu', '1');
    await expect(page.locator('textarea')).toHaveValue(hairAction);
  } finally { await context.close(); }
});

test('M2 T06: transient dialogue changes retire a stroke even when the initial line is empty', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = await cheekCenter(page, 'hair');
    const editor = page.locator('textarea'), canvas = page.locator('main canvas');
    const actor = page.locator('main img');
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    // Removing the dialogue need not mutate any ancestor of the portrait.
    await page.locator('main section').evaluate(section => {
      const wrapper = document.createElement('div');
      section.before(wrapper);
      wrapper.append(section);
    });
    await page.addStyleTag({content: '.player-hint {display:none} .message:empty {display:none} .shown {display:block}'});
    const decorations = ['decorations', 'css-hidden', 'hidden-cleared'];
    for (const change of ['paragraph', 'empty', 'text', 'container', ...decorations,
      'cleared', 'cleared-text', 'visible-override']) {
      await page.locator('section p').evaluateAll(([speaker, line], change) => {
        const filled = ['paragraph', 'css-hidden', 'cleared', 'visible-override'].includes(change);
        speaker.textContent = filled ? '인물' : '';
        line.textContent = filled ? '첫 장면' : '';
        if (change === 'text') line.append(document.createTextNode(''));
      }, change);
      await editor.fill('원문');
      await page.mouse.move(hair.x - 6, hair.y);
      await page.mouse.down();
      await page.mouse.move(hair.x + 6, hair.y, {steps: 3});
      await expect(canvas).toHaveCount(1);
      await page.locator('#line').evaluate((line, change) => {
        const section = line.closest('section');
        if (['css-hidden', 'hidden-cleared', 'cleared', 'visible-override'].includes(change)) {
          const next = document.createElement('p');
          const hidden = change === 'css-hidden' || change === 'hidden-cleared';
          next.className = hidden ? 'player-hint' : change === 'cleared' ? 'message' : 'player-hint shown';
          next.textContent = '다음 장면';
          line.after(next);
          if (next.checkVisibility() === hidden) throw new Error('Unexpected paragraph visibility');
          if (change === 'cleared' || change === 'hidden-cleared') next.replaceChildren();
          next.remove();
        } else if (change === 'cleared-text') {
          const text = document.createTextNode('다음 대사');
          line.append(text);
          text.data = '';
          text.remove();
        } else if (change === 'paragraph') {
          const next = document.createElement('p');
          next.innerHTML = '<span>다음 장면</span>';
          line.after(next);
          next.remove();
        } else if (change === 'empty') {
          line.textContent = '다음 장면';
          line.textContent = '';
        } else if (change === 'text') {
          line.firstChild.data = '다음 장면';
          line.firstChild.data = '';
        } else if (change === 'container') {
          const other = section.cloneNode(true);
          section.replaceWith(other);
          other.replaceWith(section);
        } else {
          for (const html of ['<span hidden>숨김</span>', '<span aria-hidden="true">장식</span>',
            '<span style="display:none">숨김</span>', '<span contenteditable="true">입력</span>',
            '<span role="tooltip">힌트</span>', '<button>버튼</button>', '<span> </span>']) {
            line.insertAdjacentHTML('afterend', html);
            line.nextSibling.remove();
          }
          const form = section.querySelector('form');
          form.insertAdjacentHTML('beforeend', '<span>2/5000</span>');
          form.lastChild.remove();
        }
      }, change);
      await page.mouse.up();
      await expect(canvas).toHaveCount(0);
      await expect(actor).toHaveCSS('mask-image', 'none');
      expect.soft(await editor.inputValue(), change).toBe(decorations.includes(change) ? '원문\n' + hairAction : '원문');
      await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    }
  } finally { await context.close(); }
});

test('M2 T06: detached hints and edits to an existing empty text node use the original context', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = await cheekCenter(page, 'hair');
    const editor = page.locator('textarea'), line = page.locator('#line');
    const canvas = page.locator('main canvas'), body = page.locator('body');
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await page.addStyleTag({content: '.hint {display:none} #shown {display:block} .dialogue > .note {display:none}'});
    for (const [change, visible] of [
      ['id-override', true], ['ancestor', false], ['nested-clear', false], ['other-parent', true],
      ['existing-text', true], ['empty-removal', false], ['whitespace', false]
    ]) {
      await line.evaluate((line, change) => {
        line.parentElement.classList.toggle('dialogue', change === 'ancestor' || change === 'nested-clear');
        line.textContent = '원래 대사';
        line.append(document.createTextNode(''));
      }, change);
      await editor.fill('원문');
      await page.mouse.move(hair.x - 6, hair.y);
      await page.mouse.down();
      await page.mouse.move(hair.x + 6, hair.y, {steps: 3});
      await expect(canvas).toHaveCount(1);
      const observed = await line.evaluate((line, change) => {
        if (['existing-text', 'empty-removal', 'whitespace'].includes(change)) {
          const text = line.lastChild;
          if (change !== 'empty-removal') text.data = change === 'whitespace' ? ' ' : '다음 대사';
          const shown = line.innerText.includes('다음 대사');
          text.data = '';
          text.remove();
          return shown;
        }
        const next = document.createElement('p');
        next.className = change === 'id-override' ? 'hint' : 'note';
        if (change === 'id-override') next.id = 'shown';
        next.append(document.createElement('span'));
        next.firstChild.textContent = '다음 대사';
        line.after(next);
        const shown = next.checkVisibility({checkOpacity: true, checkVisibilityCSS: true});
        if (change === 'nested-clear') next.replaceChildren();
        next.remove();
        return shown;
      }, change);
      await page.mouse.up();
      expect(observed, change).toBe(visible);
      await expect(canvas).toHaveCount(0);
      await expect(page.locator('main img')).toHaveCSS('mask-image', 'none');
      expect.soft(await editor.inputValue(), change).toBe(visible ? '원문' : '원문\n' + hairAction);
      await expect(body).not.toHaveAttribute('data-sent', 'yes');
      await expect(body).toHaveAttribute('data-progress', '0');
    }
  } finally { await context.close(); }
});

test('T06: dialogue history distinguishes moves into hidden storage from hidden decorations', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea'), line = page.locator('#line');
    const image = page.locator('main img'), body = page.locator('body');
    const canvas = page.locator('main canvas'), rect = await image.boundingBox();
    const starts = {};
    for (const part of ['hair', 'left', 'right']) {
      const box = await page.locator('[data-zone=' + part + ']').boundingBox();
      starts[part] = {
        x: part === 'hair' ? box.x + box.width / 2 : part === 'left' ? box.x + box.width + 2 : box.x - 2,
        y: part === 'hair' ? box.y + box.height + 2 : box.y + box.height / 2
      };
    }
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    // A type selector later in the sheet must not override a more specific rule.
    await page.addStyleTag({content: `
      .hint, .stage > .note {display:none}
      .shown {display:block}
      #shown {display:block}
      .forced {display:none !important}
      p {display:block}
    `});
    await line.evaluate(line => {
      line.parentElement.classList.add('stage');
      const park = document.createElement('div');
      park.id = 'park';
      park.hidden = true;
      line.after(park);
    });
    for (const [part, start] of Object.entries(starts)) {
      const cases = [
        ['control', false], ['move-text', true], ['move-paragraph', true],
        ['hidden-hint', false], ['move-empty', false], ['restored', false]
      ];
      if (part === 'hair') cases.push(
        ['same-priority', true], ['id', true], ['important', false], ['hidden-parent', false],
        ['edit-after-move', false], ['mixed', true], ['hidden-to-visible', true],
        ['hide-after-insert', true], ['class-round-trip', true], ['hidden-throughout', false]
      );
      for (const [change, visible] of cases) {
        await line.evaluate((line, change) => {
          document.getElementById('park').replaceChildren();
          document.getElementById('notice')?.remove();
          if (['class-round-trip', 'hidden-throughout'].includes(change)) {
            const notice = document.createElement('p');
            notice.id = 'notice';
            notice.className = 'hint';
            notice.textContent = '다음 대사';
            line.after(notice);
          }
          line.textContent = '원래 대사';
          line.append(document.createTextNode(''));
        }, change);
        await editor.fill('원문');
        await page.mouse.move(start.x, start.y);
        await expect(page.locator('[data-hand]')).toHaveAttribute('data-hand', 'open');
        await page.mouse.down();
        await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height * .35, {steps: 5});
        await expect(canvas).toHaveCount(1);
        const observed = await line.evaluate((line, change) => {
          const park = document.getElementById('park');
          if (change === 'control' || change === 'restored') return false;
          const notice = document.getElementById('notice');
          if (notice) {
            notice.className = change === 'class-round-trip' ? 'shown' : 'note';
            const shown = notice.checkVisibility();
            notice.className = 'hint';
            return shown;
          }
          if (['move-text', 'move-empty', 'edit-after-move'].includes(change)) {
            const text = line.lastChild;
            if (change === 'edit-after-move') park.append(text);
            if (change !== 'move-empty') text.data = '다음 대사';
            const shown = line.innerText.includes('다음 대사');
            text.data = '';
            if (change !== 'edit-after-move') park.append(text);
            return shown;
          }
          const next = document.createElement('p');
          next.textContent = '다음 대사';
          if (change === 'hidden-to-visible') park.append(next);
          if (change === 'mixed') {
            const hint = next.cloneNode(true);
            hint.className = 'hint';
            line.after(hint);
            hint.remove();
          }
          if (change === 'hidden-parent') next.className = 'note';
          if (change === 'hidden-hint') next.className = 'hint';
          if (change === 'same-priority') next.className = 'hint shown';
          if (change === 'id') { next.className = 'hint'; next.id = 'shown'; }
          if (change === 'important') { next.className = 'forced'; next.style.display = 'block'; }
          line.after(next);
          const shown = next.checkVisibility({checkOpacity: true, checkVisibilityCSS: true});
          if (change === 'hide-after-insert') { next.id = 'notice'; next.className = 'hint'; }
          else if (['move-paragraph', 'mixed', 'hidden-to-visible'].includes(change)) park.append(next);
          else next.remove();
          return shown;
        }, change);
        await page.mouse.up();
        const label = part + ' ' + change;
        expect(observed, label).toBe(visible);
        await expect(canvas).toHaveCount(0);
        await expect(image).toHaveCSS('mask-image', 'none');
        const action = part === 'hair' ? hairAction : pullAction;
        expect.soft(await editor.inputValue(), label).toBe(visible ? '원문' : '원문\n' + action);
        await expect(body).toHaveAttribute('data-progress', '0');
        await expect(body).not.toHaveAttribute('data-sent', 'yes');
      }
    }
  } finally { await context.close(); }
});

async function checkDialogueDrag(page, part, point, visible, label, changeDialogue) {
  const editor = page.locator('textarea'), canvas = page.locator('main canvas'), body = page.locator('body');
  await editor.fill('원문');
  await page.mouse.move(point.x - 6, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 6, point.y, {steps: 3});
  await expect(canvas).toHaveCount(1);
  const shown = await changeDialogue();
  await page.mouse.up();
  expect(shown, label).toBe(visible);
  await expect(canvas).toHaveCount(0);
  await expect(page.locator('main img')).toHaveCSS('mask-image', 'none');
  const expected = visible ? '원문' : '원문\n' + (part === 'hair' ? hairAction : pullAction);
  expect.soft(await editor.inputValue(), label).toBe(expected);
  await expect(body).toHaveAttribute('data-progress', '0');
  await expect(body).not.toHaveAttribute('data-sent', 'yes');
}

// Run the same transitions within one observer delivery and across frames.
// Check the browser's rendered state independently of the extension's verdict.
for (const part of ['hair', 'left', 'right']) {
  test('T06: dialogue root and inherited visibility on ' + part, async () => {
    const context = await open('');
    try {
      const page = await prepareCheeks(context);
      const point = await cheekCenter(page, part);
      const line = page.locator('#line');
      await page.getByRole('button', toggle).click({modifiers: ['Shift']});
      await page.addStyleTag({content: `
        .stage > .mark, #stage > .mark, .hint, .gone {display:none}
        .conceal {visibility:hidden}
        .transparent {opacity:0}
        .reveal {display:block; visibility:visible; opacity:1}
      `});
      const cases = [
        ['unchanged', false], ['root-show', true], ['inner-show', true], ['root-hide', false],
        ['show-child', true], ['hide-child', false], ['display-child', false], ['restored', false]
      ];
      if (part === 'hair') cases.push(
        ['root-id', true], ['stable-parent', true], ['opacity-child', false], ['nested', true]
      );
      for (const delayed of [false, true]) {
        for (const [change, visible] of cases) {
          await line.evaluate((line, change) => {
            const root = line.parentElement;
            root.querySelector('[data-pending]')?.remove();
            root.classList.toggle('stage', change === 'root-show');
            root.id = change === 'root-id' ? 'stage' : '';
            if (!['root-show', 'inner-show', 'root-id', 'stable-parent'].includes(change)) return;
            const pending = document.createElement('p');
            pending.dataset.pending = '';
            pending.className = change === 'stable-parent' ? 'conceal' : change === 'inner-show' ? 'hint' : 'mark';
            pending.textContent = '다음 대사';
            line.after(pending);
          }, change);
          const label = [part, delayed ? 'two frames' : 'same task', change].join(' ');
          await checkDialogueDrag(page, part, point, visible, label, () => line.evaluate(async (line, {change, delayed}) => {
            if (['unchanged', 'restored'].includes(change)) return false;
            const root = line.parentElement, pending = root.querySelector('[data-pending]');
            const visible = el => el.getClientRects().length > 0 &&
              el.checkVisibility({checkOpacity: true, checkVisibilityCSS: true});
            const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            if (pending && change !== 'stable-parent') {
              if (visible(pending)) throw new Error('Expected a hidden paragraph before the change');
              const target = change === 'inner-show' ? pending : root;
              const key = change === 'root-id' ? 'id' : 'className';
              const old = target[key];
              target[key] = '';
              const seen = visible(pending);
              if (delayed) await frames();
              target[key] = old;
              if (visible(pending)) throw new Error('Expected a hidden paragraph after restoration');
              return seen;
            }
            const parent = pending ?? document.createElement('p');
            const child = document.createElement('span');
            if (change === 'root-hide') {
              root.classList.add('stage');
              parent.className = 'mark';
            } else {
              if (!pending) parent.className = change === 'display-child' ? 'gone'
                : change === 'opacity-child' ? 'transparent' : 'conceal';
              if (change !== 'hide-child') child.className = 'reveal';
            }
            const leaf = change === 'nested' ? child.appendChild(document.createElement('em')) : child;
            leaf.textContent = '다음 대사';
            parent.append(child);
            if (!pending) line.after(parent);
            const seen = visible(leaf);
            if (delayed) await frames();
            if (pending) child.remove();
            else parent.remove();
            if (change === 'root-hide') root.classList.remove('stage');
            return seen;
          }, {change, delayed}));
        }
      }
    } finally { await context.close(); }
  });

  test('T06: dialogue under display:contents on ' + part, async () => {
    const context = await open('');
    try {
      const page = await prepareCheeks(context);
      const point = await cheekCenter(page, part);
      await page.getByRole('button', toggle).click({modifiers: ['Shift']});
      await page.addStyleTag({content: '.group {display:contents} .off {display:none}'});
      const cases = [
        ['insert', true], ['edit', true], ['reveal', true], ['hidden', false],
        ['nested', true], ['direct', true], ['hidden-parent', false], ['restored', false]
      ];
      if (part === 'hair') cases.push(
        ['transparent-parent', false], ['inherited', false], ['override', true], ['direct-edit', true]
      );
      for (const delayed of [false, true]) {
        for (const [change, visible] of cases) {
          await page.locator('#line').evaluate((line, change) => {
            document.querySelector('#holder')?.remove();
            const holder = document.createElement('div');
            holder.id = 'holder';
            if (change === 'hidden-parent') holder.hidden = true;
            if (change === 'transparent-parent') holder.style.opacity = '0';
            const host = document.createElement('div');
            host.className = 'group';
            if (change === 'inherited' || change === 'override') host.style.visibility = 'hidden';
            if (change === 'nested') {
              const wrapper = holder.appendChild(document.createElement('div'));
              wrapper.className = 'group';
              wrapper.append(host);
            } else holder.append(host);
            host.id = 'group';
            if (change === 'reveal') host.innerHTML = '<span class="off">다음 대사</span>';
            if (change === 'direct-edit') host.append(document.createTextNode(''));
            line.after(holder);
          }, change);
          const label = [part, delayed ? 'two frames' : 'same task', change].join(' ');
          await checkDialogueDrag(page, part, point, visible, label, () =>
            page.locator('#group').evaluate(async (host, {change, delayed}) => {
              if (change === 'restored') return false;
              if (host.getClientRects().length) throw new Error('Expected a boxless wrapper');
              const direct = change === 'direct' || change === 'direct-edit';
              const existing = change === 'reveal' || change === 'direct-edit';
              const child = existing ? host.firstChild :
                direct ? document.createTextNode('다음 대사') : document.createElement('span');
              if (change === 'reveal') child.classList.remove('off');
              else if (change === 'direct-edit') child.data = '다음 대사';
              else {
                if (change === 'hidden') child.className = 'off';
                if (change === 'override') child.style.visibility = 'visible';
                if (!direct && change !== 'edit') child.textContent = '다음 대사';
                host.append(child);
                if (change === 'edit') child.textContent = '다음 대사';
              }
              const range = document.createRange();
              range.selectNodeContents(child);
              const shown = range.getClientRects().length > 0 &&
                (direct || child.checkVisibility({checkOpacity: true, checkVisibilityCSS: true}));
              if (delayed) await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
              if (change === 'reveal') child.classList.add('off');
              else if (change === 'direct-edit') child.data = '';
              else child.remove();
              return shown;
            }, {change, delayed}));
        }
      }
    } finally { await context.close(); }
  });
}

test('M2 T06/T40: hair aborts on scene or image change, lost canvas, Esc, disable and resize', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const button = page.getByRole('button', toggle);
    const canvas = page.locator('main canvas'), actor = page.locator('main img');
    const hair = await cheekCenter(page, 'hair');
    for (const reason of ['line', 'image', 'lost canvas', 'escape', 'resize', 'disable']) {
      await page.mouse.move(hair.x, hair.y);
      await page.mouse.down();
      await page.mouse.move(hair.x + 8, hair.y);
      await expect(canvas).toHaveCount(1);
      if (reason === 'line') await page.locator('#line').evaluate(el => {
        const line = el.textContent;
        el.textContent = '다음 장면';
        el.textContent = line;
      });
      if (reason === 'escape') await page.keyboard.press('Escape');
      if (reason === 'image') await actor.evaluate(el => {
        const url = el.src;
        el.src = url + '?scene=2';
        el.src = url;
      });
      if (reason === 'lost canvas') await canvas.evaluate(el => el.remove());
      if (reason === 'resize') await actor.evaluate(el => { el.width += 2; });
      if (reason === 'disable') await button.press('Space');
      await expect(canvas).toHaveCount(0);
      await expect(actor).toHaveCSS('mask-image', 'none');
      await page.mouse.up();
      await expect(page.locator('textarea')).toHaveValue('');
    }
    // Keyboard presses do not wait for the pending storage write to enable the toggle.
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(button).toBeEnabled();
    await button.press('Space');
    await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    await page.mouse.move(hair.x, hair.y);
    await page.mouse.down();
    await page.mouse.move(hair.x + 8, hair.y);
    await page.mouse.up();
    await expect(page.locator('textarea')).toHaveValue(hairAction);
  } finally { await context.close(); }
});

test('M2 T07: compare native image drag, selection and wheel with touch disabled', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = await cheekCenter(page, 'hair'), left = await cheekCenter(page, 'left');
    const button = page.getByRole('button', toggle);
    await page.evaluate(() => { document.body.style.minHeight = '1800px'; });
    async function outside() {
      await page.evaluate(() => {
        document.body.dataset.progress = '0';
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('#line'));
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      });
      await page.mouse.move(hair.x, hair.y);
      await page.mouse.down();
      await page.mouse.move(left.x, left.y, {steps: 4});
      await page.mouse.up();
      await page.mouse.wheel(0, 100);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
      const result = await page.evaluate(() => ({
        text: getSelection().toString(), clicks: document.body.dataset.progress, scroll: scrollY
      }));
      await page.evaluate(() => scrollTo(0, 0));
      return result;
    }
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    const baseline = await outside();
    expect(baseline.clicks).toBe('0');
    await button.click();
    await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    expect(await outside()).toEqual(baseline);
    await page.getByRole('button', {name: '신고'}).click();
    await expect(page.locator('body')).toHaveAttribute('data-menu', '1');
    // When the page itself prevents drag, the same outside gesture still clicks.
    await page.locator('main img').evaluate(el => el.addEventListener('dragstart', e => e.preventDefault()));
    await button.click();
    const withoutDrag = await outside();
    expect(withoutDrag.clicks).toBe('1');
    await button.click();
    await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    expect(await outside()).toEqual(withoutDrag);
    await expect(page.locator('main canvas')).toHaveCount(0);
    await expect(page.locator('textarea')).toHaveValue('');
  } finally { await context.close(); }
});

test('M2 T07/T40: interrupted hair drags preserve the native click baseline', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = await cheekCenter(page, 'hair'), left = await cheekCenter(page, 'left');
    const button = page.getByRole('button', toggle), body = page.locator('body');
    const canvas = page.locator('main canvas'), image = page.locator('main img');
    async function drag(enabled, reason) {
      await body.evaluate(el => { el.dataset.progress = '0'; });
      await page.mouse.move(hair.x, hair.y);
      await page.mouse.down();
      await page.mouse.move(hair.x + 9, hair.y, {steps: 3});
      if (enabled) await expect(canvas).toBeVisible();
      if (reason === 'escape') await page.keyboard.press('Escape');
      if (reason === 'lost canvas' && enabled) await canvas.evaluate(el => el.remove());
      await expect(canvas).toHaveCount(0);
      await expect(image).toHaveCSS('mask-image', 'none');
      await page.mouse.move(left.x, left.y);
      await page.mouse.up();
      return body.getAttribute('data-progress');
    }
    let menus = 0;
    for (const draggable of [true, false]) {
      await image.evaluate((el, value) => { el.draggable = value; }, draggable);
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      const baseline = await drag(false, 'escape');
      expect(baseline).toBe(draggable ? '0' : '1');
      await button.click();
      await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
      for (const reason of ['escape', 'lost canvas']) {
        expect(await drag(true, reason), reason).toBe(baseline);
        await page.getByRole('button', {name: '신고'}).click();
        await expect(body).toHaveAttribute('data-menu', String(++menus));
      }
    }
    await expect(page.locator('textarea')).toHaveValue('');
  } finally { await context.close(); }
});

test('M2 T07: cancelled native drag cannot advance dialogue across exit, blur or remount', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = await cheekCenter(page, 'hair'), left = await cheekCenter(page, 'left');
    const body = page.locator('body'), button = page.getByRole('button', toggle);
    const canvas = page.locator('main canvas'), image = page.locator('main img');
    await page.evaluate(() => {
      document.body.append(document.createElement('iframe'));
      window.addEventListener('blur', () => { document.body.dataset.blurred = 'yes'; });
    });
    async function toggleTouch(enabled) {
      await expect(button).toBeEnabled();
      await button.press('Space');
      await expect(button).toHaveAttribute('aria-pressed', String(enabled));
      if (enabled) await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    }
    async function drag(reason) {
      await body.evaluate(el => { el.dataset.progress = '0'; });
      await page.mouse.move(hair.x, hair.y);
      await page.mouse.down();
      await page.mouse.move(hair.x + 9, hair.y, {steps: 3});
      if (reason !== 'baseline') await expect(canvas).toBeVisible();
      if (reason === 'exit') await page.mouse.move(-20, hair.y);
      if (reason === 'blur') {
        await page.locator('body > iframe').evaluate(frame => {
          delete document.body.dataset.blurred;
          frame.contentWindow.focus();
        });
        await expect(body).toHaveAttribute('data-blurred', 'yes');
      }
      if (reason === 'disable' || reason === 'remount') await toggleTouch(false);
      if (reason === 'remount') await toggleTouch(true);
      await expect(canvas).toHaveCount(0);
      await expect(image).toHaveCSS('mask-image', 'none');
      await page.mouse.move(left.x, left.y);
      await page.mouse.up();
      return body.getAttribute('data-progress');
    }
    let menus = 0;
    await toggleTouch(false);
    for (const draggable of [true, false]) {
      await image.evaluate((el, value) => { el.draggable = value; }, draggable);
      const baseline = await drag('baseline');
      expect(baseline).toBe(draggable ? '0' : '1');
      await toggleTouch(true);
      for (const reason of ['exit', 'blur', 'remount', 'disable']) {
        expect(await drag(reason), reason).toBe(baseline);
        await page.getByRole('button', {name: '신고'}).click();
        await expect(body).toHaveAttribute('data-menu', String(++menus));
      }
    }
    await expect(page.locator('textarea')).toHaveValue('');
  } finally { await context.close(); }
});

test('M2 T06/T11/T15/T40: frame exit and room changes invalidate a held stroke', async () => {
  const context = await open('');
  try {
    const page = context.pages()[0];
    await page.setViewportSize({width: 1000, height: 900});
    await page.goto('https://zeta-ai.io/ko/zeta-labs');
    await page.locator('iframe').evaluate(frame => { frame.width = 900; frame.height = 850; });
    const player = page.frameLocator('iframe');
    await player.locator('main img').evaluate(img => { img.width = 760; img.height = 680; });
    const button = player.getByRole('button', toggle);
    await button.click({modifiers: ['Shift']});
    const canvas = player.locator('main canvas'), body = player.locator('body');
    await expect(player.locator('[data-zone="hair"]')).toBeVisible();
    const {x, y} = await cheekCenter(player, 'hair');
    for (const step of ['exit', 'room', 'return']) {
      await page.mouse.move(x, y, {steps: 4});
      await page.mouse.down();
      await page.mouse.move(x + 20, y);
      await expect(canvas).toBeVisible();
      if (step === 'exit') await page.mouse.move(3, y);
      if (step === 'room') {
        await body.evaluate(() => history.pushState({}, '', '/ko/vn/rooms/other'));
        await expect(canvas).toHaveCount(0);
        await body.evaluate(() => history.pushState({}, '', '/ko/vn/rooms/test'));
        await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
      }
      if (step !== 'return') await expect(canvas).toHaveCount(0);
      await page.mouse.move(x, y);
      await expect(player.locator('textarea')).toHaveValue('');
      await page.mouse.up();
      await expect(player.locator('textarea')).toHaveValue(step === 'return' ? hairAction : '');
    }
  } finally { await context.close(); }
});

test('M2 T07/T16/T17: occluded, cropped and missing hair cannot start a stroke', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    await mockEmptyImage(page);
    const actor = page.locator('main img').first(), hair = page.locator('[data-zone="hair"]');
    const {x, y} = await cheekCenter(page, 'hair');
    async function rejected(top) {
      await page.mouse.move(x, top);
      await expect(page.locator('[data-hand]')).toHaveCount(0);
      await page.mouse.down();
      await page.mouse.move(x + 8, top);
      await page.mouse.up();
      await expect(page.locator('main canvas')).toHaveCount(0);
      await expect(page.locator('textarea')).toHaveValue('');
    }
    await actor.evaluate(img => {
      const other = img.cloneNode();
      other.alt = '둘째';
      other.style.cssText += ';position:fixed;top:8px;left:8px';
      img.after(other);
    });
    await expect(hair).toHaveCount(2);
    await rejected(y);
    await page.locator('img[alt="둘째"]').evaluate(img => img.remove());
    await actor.evaluate((img, y) => { img.style.objectPosition = '50% ' + (10 - y) + 'px'; }, y);
    await expect(hair).toHaveCount(0);
    await expect(page.locator('[data-zone="left"]')).toHaveCount(1);
    await rejected(10);
    await actor.evaluate(img => {
      img.style.objectPosition = '';
      img.src = 'https://assets-labs.zeta-ai.io/assets/empty.png';
    });
    await expect(page.getByRole('button', toggle)).toHaveAttribute('aria-description', '얼굴을 찾지 못했어요.');
    await rejected(y);
  } finally { await context.close(); }
});

test('M2 T11: large hair round trip and chord cancellation on both parts', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    await page.setViewportSize({width: 1850, height: 1850});
    await page.locator('main img').evaluate(img => {
      img.width = 1800;
      img.height = 1680;
      img.draggable = false;
    });
    const body = page.locator('body'), editor = page.locator('textarea');
    const marker = page.locator('[data-zone="hair"]');
    await expect.poll(async () => {
      const rect = await marker.boundingBox();
      return Math.min(rect.width, rect.height);
    }).toBeGreaterThanOrEqual(24);
    const hair = await cheekCenter(page, 'hair'), left = await cheekCenter(page, 'left');
    let menus = 0;
    for (const origin of [hair, left]) {
      for (const first of ['left', 'right']) {
        for (const fraction of [0, .625]) {
          const x = Math.floor(origin.x) + fraction, y = Math.floor(origin.y) + fraction;
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.down({button: 'right'});
          // Exercise an omitted click too. The next press must discard its marker.
          if (!fraction) await page.evaluate(() => {
            window.addEventListener('click', event => {
              if (event.target.matches('img')) event.stopImmediatePropagation();
            }, {capture: true, once: true});
          });
          await page.mouse.up({button: first});
          await page.mouse.up({button: first === 'left' ? 'right' : 'left'});
          await expect(body).toHaveAttribute('data-progress', '0');
          await expect(editor).toHaveValue('');
          await expect(page.locator('main canvas')).toHaveCount(0);
          await page.getByRole('button', {name: '신고'}).click();
          await expect(body).toHaveAttribute('data-menu', String(++menus));
        }
      }
    }
    await page.mouse.move(hair.x, hair.y);
    await page.mouse.down();
    await page.mouse.move(hair.x + 20, hair.y);
    await expect(page.locator('main canvas')).toBeVisible();
    await page.mouse.move(hair.x, hair.y);
    await expect(editor).toHaveValue('');
    await page.mouse.up();
    await expect(body).toHaveAttribute('data-progress', '0');
    await expect(editor).toHaveValue(hairAction);
  } finally { await context.close(); }
});

test('M2: a stationary stroke follows changes to the portrait clip', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const img = page.locator('main img'), canvas = page.locator('main canvas');
    const {x, y} = await cheekCenter(page, 'hair');
    await img.evaluate(img => {
      const frame = document.createElement('div');
      frame.style.overflow = 'hidden';
      img.before(frame);
      frame.append(img);
    });
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 8, y);
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveCSS('clip-path', 'none');
    await img.evaluate((img, edge) => {
      const frame = img.parentElement;
      frame.style.width = (edge - frame.getBoundingClientRect().left) + 'px';
    }, Math.ceil(x) + 10);
    await expect(canvas).toHaveCSS('clip-path', /^inset/);
    await img.evaluate(img => { img.parentElement.style.width = ''; });
    await expect(canvas).toHaveCSS('clip-path', 'none');
    await page.mouse.up();
    await expect(page.locator('textarea')).toHaveValue(hairAction);
    await expect(canvas).toHaveCount(0);
  } finally { await context.close(); }
});

for (const [selector, capture] of [['main img', false], ['main', false], ['main', true]])
test('M2: stopping dragstart at ' + selector + ', capture=' + capture, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'hair');
    await page.locator(selector).evaluate((node, capture) => {
      node.addEventListener('dragstart', event => {
        event.stopPropagation();
        document.body.dataset.drag = 'seen';
      }, {capture});
    }, capture);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 8, y, {steps: 2});
    await page.mouse.move(x, y);
    await page.mouse.up();
    const body = page.locator('body');
    await expect(body).toHaveAttribute('data-drag', 'seen');
    await expect(page.locator('textarea')).toHaveValue(hairAction);
    await expect(body).toHaveAttribute('data-progress', '0');
    await expect(page.locator('main canvas')).toHaveCount(0);
  } finally { await context.close(); }
});

for (const part of ['hair', 'left'])
test('M2: losing the painted canvas during drag or at release cancels ' + part, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, part);
    const body = page.locator('body'), canvas = page.locator('main canvas');
    const editor = page.locator('textarea');
    await editor.fill('원문');
    const image = page.locator('main img');
    async function drag() {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 8, y);
      await expect(canvas).toBeVisible();
      await page.mouse.move(x, y);
    }
    for (const loss of ['removed', 'collapsed', 'resized', 'hidden', 'transparent', 'empty']) {
      await drag();
      const atRelease = ['removed', 'collapsed', 'resized'].includes(loss);
      await canvas.evaluate((layer, {loss, atRelease}) => {
        function invalidate() {
          if (loss === 'removed') layer.remove();
          if (loss === 'collapsed') layer.style.display = 'none';
          if (loss === 'resized') layer.style.width = '1px';
          if (loss === 'hidden') layer.style.visibility = 'hidden';
          if (loss === 'transparent') layer.style.opacity = '0';
          if (loss === 'empty') layer.width = 0;
          document.body.dataset.loss = loss;
        }
        // Invalidate before document capture, without an intervening frame.
        if (atRelease) {
          window.addEventListener('pointerup', invalidate, {capture: true, once: true});
        } else invalidate();
      }, {loss, atRelease});
      if (!atRelease) {
        await expect(canvas).toHaveCount(0);
        await expect(image).toHaveCSS('mask-image', 'none');
      }
      await page.mouse.up();
      await expect(body).toHaveAttribute('data-loss', loss);
      await expect(canvas).toHaveCount(0);
      await expect(image).toHaveCSS('mask-image', 'none');
      await expect(editor).toHaveValue('원문');
    }
    await drag();
    await page.mouse.up();
    await expect(editor).toHaveValue('원문\n' + (part === 'hair' ? hairAction : pullAction));
    await expect(canvas).toHaveCount(0);
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

for (const rich of [false, true])
test('M2 T05/T21/T23–25/T38: strokes preserve the draft and suppress only consecutive repeats, rich=' + rich, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    await page.setViewportSize({width: 1000, height: 1100});
    const hair = await cheekCenter(page, 'hair'), cheek = await cheekCenter(page, 'left');
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    const original = '오늘 많이 힘들었지?';
    if (rich) await page.locator('textarea').evaluate(el => {
      el.outerHTML = '<div contenteditable="true" role="textbox" style="white-space:pre-wrap" aria-label="행동이나 대사를 입력하세요"><b>오늘 많이 힘들었지?</b></div>';
    });
    const editor = page.getByRole('textbox'), body = page.locator('body');
    const read = () => rich ? editor.innerText() : editor.inputValue();
    if (!rich) await editor.fill(original);
    await editor.evaluate(el => {
      el.focus();
      if (el.isContentEditable) {
        const text = el.querySelector('b').firstChild;
        getSelection().setBaseAndExtent(text, 3, text, 5);
      } else el.setSelectionRange(3, 5);
      document.body.dataset.effects = '0';
      new MutationObserver(records => {
        for (const {addedNodes} of records) for (const node of addedNodes) {
          if (node.nodeName === 'CANVAS' && !node.hasAttribute('data-zeta-gaze')) document.body.dataset.effects++;
        }
      }).observe(document.querySelector('main'), {childList: true, subtree: true});
    });
    const stroke = () => touch(page, hair, 'hair');
    const poke = () => page.mouse.click(cheek.x, cheek.y);
    const clear = async () => {
      await editor.selectText();
      await page.keyboard.press('Backspace');
    };
    for (let i = 1; i <= 2; i++) {
      await stroke();
      await expect(body).toHaveAttribute('data-effects', String(i));
      await expect(page.locator('main canvas')).toHaveCount(0);
      expect(await read()).toBe(original + '\n' + hairAction);
    }
    await poke();
    await expect(body).toHaveAttribute('data-effects', '3');
    expect(await read()).toBe([original, hairAction, action].join('\n'));
    if (rich) await expect(editor.locator('b').first()).toHaveText(original);

    await clear();
    for (let i = 1; i <= 3; i++) {
      await stroke();
      await expect(body).toHaveAttribute('data-effects', String(3 + i));
      await expect(page.locator('main canvas')).toHaveCount(0);
      expect(await read()).toBe(hairAction);
    }
    await poke();
    await stroke();
    expect(await read()).toBe([hairAction, action, hairAction].join('\n'));
    await clear();
    await stroke();
    expect(await read()).toBe(hairAction);
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.insertText('괜찮아?');
    await stroke();
    expect(await read()).toBe([hairAction, '괜찮아?', hairAction].join('\n'));
    await clear();
    await page.keyboard.insertText('하나');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.insertText('둘');
    await page.keyboard.press('Shift+Enter');
    await poke();
    await stroke();
    expect(await read()).toBe(['하나', '둘', action, hairAction].join('\n'));
    await expect(body).toHaveAttribute('data-progress', '0');
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('M2 NFR-04: resizing leaves the old position inactive and the new one usable', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea');
    const before = await cheekCenter(page, 'hair');
    await page.locator('main img').evaluate(el => { el.style.width = '75vw'; });
    await page.setViewportSize({width: 600, height: 950});
    await expect.poll(async () => (await cheekCenter(page, 'hair')).x).toBeLessThan(before.x - 100);
    const after = await cheekCenter(page, 'hair');
    await touch(page, before, 'hair');
    await expect(editor).toHaveValue('');
    await touch(page, after, 'hair');
    await expect(editor).toHaveValue(hairAction);
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('M2 FR-04: a rejected write and a page-owned mask survive recovery without retries', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea'), image = page.locator('main img');
    await editor.fill('원문');
    await editor.evaluate(el => {
      el.dataset.writes = '0';
      el.oninput = () => {
        el.dataset.writes++;
        el.value = '원문';
        document.querySelector('main img').style.maskImage = 'linear-gradient(black, black)';
      };
    });
    await touch(page, await cheekCenter(page, 'hair'), 'hair');
    await expect(page.locator('[data-zeta-official-touch] output[role=status]')).toContainText('담긴 문장을 직접 확인');
    await expect(page.locator('main canvas')).toHaveCount(0);
    await expect(image).toHaveCSS('mask-image', /linear-gradient/);
    await expect(editor).toHaveValue('원문');
    await expect(editor).toHaveAttribute('data-writes', '1');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

const calibrationButton = (page, name) => page.getByRole('button', {name, exact: true});
const calibrationDialog = page => page.getByRole('dialog', {name: '얼굴 위치 보정'});

async function adjustCheek(page) {
  const marker = calibrationButton(page, '왼쪽 볼');
  const box = await marker.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + box.height * 1.3, {steps: 5});
  await page.mouse.up();
  await marker.press('ArrowDown');
}

test('calibration T18/33/34/43 and FR-18: apply, cancel, restart and switch images in the packaged player', async ({}, info) => {
  const profile = info.outputPath('profile');
  let context = await open(profile);
  try {
    let page = await prepareCheeks(context);
    const edit = calibrationButton(page, '위치 보정');
    const editor = page.locator('textarea');
    await editor.fill('원문');
    const before = await cheekCenter(page, 'left');
    await edit.press('Enter');
    await expect(calibrationDialog(page)).toBeVisible();
    // Opening a detected face must position the controls in the zoomed crop.
    const cheek = calibrationButton(page, '왼쪽 볼');
    const zoomed = await cheek.boundingBox();
    await calibrationButton(page, '전체 보기').click();
    await calibrationButton(page, '얼굴 확대').click();
    expect(await cheek.boundingBox()).toEqual(zoomed);
    await adjustCheek(page);
    await page.keyboard.press('Escape');
    await expect(edit).toBeFocused();
    await expect(page.locator('[data-zone="left"]')).toBeVisible();
    expect(await cheekCenter(page, 'left')).toEqual(before);
    await edit.click();
    await adjustCheek(page);
    await calibrationButton(page, '적용').click();
    await expect(edit).toBeFocused();
    await expect(page.locator('[data-zone="left"]')).toBeVisible();
    const after = await cheekCenter(page, 'left');
    expect(after.y).toBeGreaterThan(before.y + 10);
    const gaze = () => page.locator('[data-zeta-gaze]');
    await page.mouse.move(715, 180);
    await expect(gaze()).toBeVisible();
    await page.mouse.click(before.x, before.y);
    await expect(editor).toHaveValue('원문');
    await page.mouse.click(after.x, after.y);
    await expect(editor).toHaveValue('원문\n' + action);
    await edit.click();
    await expect(page.locator('main canvas,[data-hand]')).toHaveCount(0);
    await adjustCheek(page);
    await calibrationButton(page, '취소').click();
    await expect(editor).toHaveValue('원문\n' + action);
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await context.close();

    context = await open(profile);
    page = context.pages()[0];
    let calls = 0;
    await context.route('**/actor.webp', route => {
      if (route.request().resourceType() === 'fetch') calls++;
      return route.fallback();
    });
    await page.setViewportSize({width: 1000, height: 900});
    await page.goto(room + '-another');
    await page.locator('main img').evaluate(img => { img.width = 760; img.height = 680; });
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone="left"]')).toBeVisible();
    expect(await cheekCenter(page, 'left')).toEqual(after);
    await expect(page.locator('[data-zeta-official-touch] iframe')).toHaveCount(0);
    expect(calls).toBe(0);
    const markers = () => page.locator('[data-zone]').evaluateAll(nodes => nodes.map(node => {
      const {x, y, width, height} = node.getBoundingClientRect();
      return {x, y, width, height};
    }));
    const saved = await markers();
    const clip = {x: 340, y: 62, width: 95, height: 50};
    const neutral = await page.screenshot({clip});
    await page.mouse.move(700, 175);
    await expect(gaze()).toBeVisible();
    await page.mouse.move(850, 175, {steps: 18});
    const looking = await page.screenshot({clip});
    const diff = await changes(page, neutral, looking, clip, {x: 363, y: 85, width: 43, height: 14});
    expect(diff.inside).toBeGreaterThan(0);
    expect(diff.outside).toBe(0);
    expect(await markers()).toEqual(saved);
    const reopen = calibrationButton(page, '위치 보정');
    await reopen.press('Enter');
    await expect(gaze()).toHaveCount(0);
    await calibrationButton(page, '적용').click();
    await expect(reopen).toBeFocused();
    await page.mouse.move(705, 140);
    await expect(gaze()).toBeVisible();
    expect(await markers()).toEqual(saved);
    expect(calls).toBe(1);
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    const change = name => page.locator('main img').evaluate((img, name) => {
      img.src = 'https://assets-labs.zeta-ai.io/assets/' + name + '.webp';
    }, name);
    await change('other');
    await expect.poll(() => leftMarkerY(page)).toBe(before.y);
    await change('actor');
    await expect.poll(() => leftMarkerY(page)).toBe(after.y);
    await page.mouse.move(710, 140);
    await expect(gaze()).toBeVisible();
    expect(calls).toBe(1);
    expect(await markers()).toEqual(saved);
  } finally { await context.close(); }
});

test('calibration T35/36/41 and FR-18 T46: manual placement enables M2, M9, M10 and failed eye recovery preserves the saved face', async ({}, info) => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const image = page.locator('main img'), editor = page.locator('textarea');
    const auto = await cheekCenter(page, 'left');
    let calls = 0;
    // T46 starts with detected eyes. Turning off must restore them even without a mouse move.
    const gaze = page.locator('[data-zeta-gaze]');
    await page.mouse.move(720, 150);
    await expect(gaze).toBeVisible();
    const toggleButton = page.getByRole('button', toggle);
    await toggleButton.press('Space');
    await expect(gaze).toHaveCount(0);
    await expect(toggleButton).toBeEnabled();
    await toggleButton.press('Space');
    await expect(toggleButton).toHaveAttribute('aria-pressed', 'true');
    await toggleButton.click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone="left"]')).toHaveCount(1);
    // Keep the actual portrait in the page. Only the detector fetch is unavailable.
    await context.route('**/manual.webp', route => {
      if (route.request().resourceType() === 'image') return route.fallback();
      calls++;
      return route.fulfill({status: 404, body: ''});
    });
    await image.evaluate(img => { img.src = 'https://assets-labs.zeta-ai.io/assets/manual.webp'; });
    const draw = calibrationButton(page, '영역 지정');
    await expect(draw).toBeVisible();
    expect(calls).toBe(1);
    await editor.fill('기존 대사');
    const dialog = calibrationDialog(page);
    async function place() {
      await draw.click();
      await expect(dialog).toContainText('머리카락');
      const box = await dialog.locator('canvas').boundingBox();
      await page.mouse.move(box.x + box.width * .408, box.y + box.height * .049);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * .593, box.y + box.height * .183, {steps: 5});
      await page.mouse.up();
      await expect(calibrationButton(page, '머리')).toBeFocused();
    }
    await place();
    await adjustCheek(page);
    await page.keyboard.press('Escape');
    await expect(draw).toBeFocused();
    await expect(page.locator('[data-zone]')).toHaveCount(0);
    await place();
    await page.screenshot({path: info.outputPath('manual-preview.png')});
    await calibrationButton(page, '왼쪽 볼').press('ArrowRight');
    await expect(editor).toHaveValue('기존 대사');
    await expect(page.locator('main canvas,[data-hand]')).toHaveCount(0);
    await calibrationButton(page, '적용').click();
    await expect(page.locator('[data-zone]')).toHaveCount(3);
    const hair = await cheekCenter(page, 'hair'), left = await cheekCenter(page, 'left');
    // Compare the sample portrait's eyes through chin with debug overlays hidden.
    const button = page.getByRole('button', toggle);
    await button.click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(0);
    const clip = {x: 330, y: 30, width: 105, height: 110};
    await page.mouse.move(hair.x, hair.y);
    await page.locator('[data-hand]').evaluate(hand => hand.style.opacity = '0');
    const face = await page.screenshot({clip, path: info.outputPath('manual-before.png')});
    await page.mouse.down();
    await page.mouse.move(hair.x + 9, hair.y);
    const patch = page.locator('main canvas');
    await expect(patch).toBeVisible();
    const bounds = await patch.boundingBox();
    expect(bounds.y + bounds.height).toBeLessThan(Math.min(auto.y, left.y));
    expect(bounds.y + bounds.height).toBeLessThan(78);
    const stroke = await page.screenshot({clip, path: info.outputPath('manual-stroke.png')});
    const diff = await changes(page, face, stroke, clip, bounds);
    expect(diff.inside).toBeGreaterThan(10);
    expect(diff.outside).toBe(0);
    await page.mouse.up();
    await expect(editor).toHaveValue('기존 대사\n' + hairAction);
    await page.mouse.click(left.x, left.y);
    await page.mouse.move(left.x, left.y);
    await page.mouse.down();
    await page.mouse.move(left.x + 7, left.y);
    await page.mouse.up();
    await expect(editor).toHaveValue(['기존 대사', hairAction, action, pullAction].join('\n'));
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress','0');
    await button.click();
    await expect(calibrationButton(page, '위치 보정')).toHaveCount(0);
    await button.click();
    await button.click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(3);
    expect(await cheekCenter(page, 'left')).toEqual(left);
    expect(calls).toBe(1);
    await page.mouse.move(700, 180);
    await expect.poll(() => calls).toBe(2);
    await page.mouse.move(left.x, left.y);
    await expect(page.locator('[data-hand]')).toBeVisible();
    await expect(gaze).toHaveCount(0);
    await image.evaluate(img => { img.style.width = '75vw'; });
    await page.setViewportSize({width: 600, height: 900});
    await expect.poll(async () => (await cheekCenter(page, 'left')).x).toBeLessThan(left.x - 100);
    await editor.fill('');
    await page.mouse.click(left.x, left.y);
    await expect(editor).toHaveValue('');
    const resized = await cheekCenter(page, 'left');
    await page.mouse.click(resized.x, resized.y);
    await expect(editor).toHaveValue(action);
    // One original 404, then one eye-only retry in the new touch session.
    expect(calls).toBe(2);
  } finally { await context.close(); }
});

test('calibration T37: actor selection and invalidation discard an unfinished edit', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea');
    await editor.fill('원문');
    await page.locator('main img').evaluate(img => {
      const other = img.cloneNode();
      other.alt = '다른 인물';
      other.src = 'https://assets-labs.zeta-ai.io/assets/other.webp';
      other.style.cssText = 'position:fixed;left:430px;top:0;object-fit:contain';
      img.after(other);
    });
    await expect(page.locator('[data-zone="left"]')).toHaveCount(2);
    const edit = calibrationButton(page, '위치 보정');
    const dialog = calibrationDialog(page);
    await edit.click();
    await calibrationButton(page, '2. 다른 인물').click();
    await adjustCheek(page);
    await page.locator('img[alt="다른 인물"]').evaluate(img => img.remove());
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[data-zone="left"]')).toHaveCount(1);
    await edit.click();
    await expect(dialog).toBeVisible();
    await page.evaluate(() => history.pushState({}, '', location.pathname + '-next'));
    await expect(dialog).toHaveCount(0);
    await expect(editor).toHaveValue('원문');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('FR-18 T44: four gaze directions change eye pixels only and leave restores the portrait', async ({}, info) => {
  const context = await open('');
  try {
    const {page, image} = await reactionScene(context);
    const editor = page.locator('textarea'), gaze = page.locator('[data-zeta-gaze]');
    // Keep the editor in view so focusing it does not scroll the portrait.
    await editor.evaluate(el => { el.style.cssText = 'position:fixed;left:20px;bottom:10px'; });
    await editor.fill('오늘\n괜찮아?');
    await editor.evaluate(el => {
      el.setSelectionRange(1, 3);
      el.oninput = () => { document.body.dataset.edited = 'yes'; };
    });
    const requests = [];
    context.on('request', request => requests.push(request.method()));
    const clip = {x: 360, y: 146, width: 210, height: 150};
    const capture = name => page.screenshot({clip, path: info.outputPath(name + '.png')});
    const before = await capture('neutral');
    // Independent bounds for the two eyes of base.webp at 1680 / 2048, left aligned.
    const eyes = {x: 426, y: 205, width: 90, height: 20};
    const measurements = {};
    for (const [name, x, y] of [['left', 50, 214], ['right', 900, 214], ['up', 474, 60], ['down', 474, 530]]) {
      await page.mouse.move(x, y);
      await expect(gaze).toBeVisible({timeout: 2500});
      await page.waitForTimeout(310);
      const axis = ['left', 'right'].includes(name) ? 'x' : 'y';
      const diff = await changes(page, before, await capture(name), clip, eyes, axis);
      measurements[name] = diff;
      const sign = ['left', 'up'].includes(name) ? -1 : 1;
      expect(diff.offsets.map(Math.sign), name).toEqual([sign, sign]);
      expect(diff.outside, name).toBe(0);
      expect(diff.inside, name).toBeGreaterThan(10);
    }
    await writeFile(info.outputPath('gaze.json'), JSON.stringify(measurements));
    await page.mouse.move(-10, -10);
    await expect(gaze).toHaveCount(0);
    expect(await changes(page, before, await capture('restored'), clip, clip)).toEqual({inside: 0, outside: 0});
    expect(await image.evaluate(img => img.style.maskImage)).toBe('');
    await expect(editor).toHaveValue('오늘\n괜찮아?');
    expect(await editor.evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([1, 3]);
    await expect(page.locator('body')).not.toHaveAttribute('data-edited', 'yes');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    expect(requests).toEqual([]);
  } finally { await context.close(); }
});

test('FR-18 T45: passive gaze yields to both pulls and preserves duplicate suppression', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const gaze = page.locator('[data-zeta-gaze]'), cheek = await cheekCenter(page, 'left');
    for (let i = 0; i < 2; i++) {
      await page.mouse.move(715, 250);
      await expect(gaze).toBeVisible();
      await page.mouse.move(cheek.x, cheek.y);
      await page.mouse.down();
      await page.mouse.move(cheek.x + 4, cheek.y);
      await expect(gaze).toHaveCount(0);
      await expect(page.locator('main canvas:not([data-zeta-gaze])')).toBeVisible();
      await page.mouse.up();
      await expect(page.locator('main canvas')).toHaveCount(0);
      await expect(page.locator('textarea')).toHaveValue(pullAction);
    }
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

test('FR-18: translation, resize, stale dialogue, calibration, replacement and room exit', async () => {
  const context = await open('', extension, 2);
  try {
    const page = await prepareCheeks(context);
    const gaze = page.locator('[data-zeta-gaze]'), image = page.locator('main img');
    await page.mouse.move(700, 150);
    await expect(gaze).toBeVisible();
    const start = await gaze.boundingBox();
    await image.evaluate(img => img.style.transform = 'translateX(33px)');
    await expect.poll(async () => (await gaze.boundingBox())?.x).toBe(start.x + 33);
    await image.evaluate(img => { img.style.objectPosition = '0% 50%'; img.height = 530; });
    await expect(gaze).toHaveCount(0);
    await page.mouse.move(600, 140);
    await expect(gaze).toBeVisible();
    expect((await gaze.boundingBox()).x).toBeLessThan(start.x - 100);
    await page.locator('#line').evaluate(el => { el.textContent = '둘'; el.textContent = '첫 장면'; });
    await expect(gaze).toHaveCount(0);
    await page.mouse.move(650, 145);
    await expect(gaze).toBeVisible();
    await calibrationButton(page, '위치 보정').press('Enter');
    await expect(calibrationDialog(page)).toBeVisible();
    await expect(gaze).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.mouse.move(660, 150);
    await expect(gaze).toBeVisible();
    // The old marker can survive until the next animation frame. Require
    // geometry from the replacement before sending its only pointer move.
    const marker = page.locator('[data-zone="left"]');
    const previousX = (await marker.boundingBox()).x;
    await image.evaluate(img => {
      const next = img.cloneNode();
      next.style.transform = 'translateX(73px)';
      img.replaceWith(next);
    });
    await expect(gaze).toHaveCount(0);
    await expect.poll(() => marker.evaluateAll(nodes => nodes[0]?.getBoundingClientRect().x))
      .toBeCloseTo(previousX + 40, 1);
    await expect(gaze).toHaveCount(0);
    await page.mouse.move(670, 150);
    await expect(gaze).toBeVisible();
    await page.evaluate(() => history.pushState({}, '', '/ko/vn/plots/end'));
    await expect(gaze).toHaveCount(0);
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('FR-18 review: single move during recovery, missing editor and 2x srcset at DPR 1', async ({}, info) => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const gaze = page.locator('[data-zeta-gaze]'), image = page.locator('main img');
    const editor = page.locator('textarea');
    const left = await cheekCenter(page, 'left');
    await page.evaluate(() => {
      document.addEventListener('pointermove', event => {
        if (!event.buttons && event.clientX === 730) {
          document.body.dataset.recovering = String(!!document.querySelector('main canvas:not([data-zeta-gaze])'));
        }
      }, true);
    });
    for (const pull of [false, true]) {
      await page.mouse.move(left.x, left.y);
      await page.mouse.down();
      if (pull) await page.mouse.move(left.x + 4, left.y);
      await page.mouse.up();
      await page.mouse.move(730, pull ? 180 : 160);
      await expect(page.locator('body')).toHaveAttribute('data-recovering', 'true');
      await expect.soft(gaze, 'one move during ' + (pull ? 'pull' : 'tap')).toBeVisible({timeout: 1800});
      await page.mouse.move(-1, -1);
      await expect(page.locator('main canvas')).toHaveCount(0);
    }
    await expect(editor).toHaveValue(action + '\n' + pullAction);
    await page.mouse.move(700, 250);
    await expect(gaze).toBeVisible();
    await editor.evaluate(el => { window.detached = el; el.remove(); });
    await expect.soft(gaze, 'editor removed').toHaveCount(0, {timeout: 1200});
    await page.mouse.move(-1, -1);
    await page.locator('form').evaluate(el => el.prepend(window.detached));

    await image.evaluate(async img => {
      img.removeAttribute('src');
      img.srcset = 'https://assets-labs.zeta-ai.io/assets/dense.webp 2x';
      await img.decode();
    });
    expect(await image.evaluate(img => [devicePixelRatio, img.naturalWidth, img.naturalHeight, img.currentSrc]))
      .toEqual([1, 576, 1024, 'https://assets-labs.zeta-ai.io/assets/dense.webp']);
    await expect.soft(page.locator('[data-zone="left"]')).toBeVisible({timeout: 4500});
    const clip = {x: 340, y: 62, width: 95, height: 50};
    const neutral = await page.screenshot({clip});
    await page.mouse.move(710, 150);
    await expect(gaze, 'density corrected eyes').toBeVisible({timeout: 2500});
    await page.waitForTimeout(250);
    const looked = await page.screenshot({clip, path: info.outputPath('dense.png')});
    const diff = await changes(page, neutral, looked, clip, {x: 363, y: 85, width: 43, height: 14});
    expect(diff.inside).toBeGreaterThan(0);
    expect(diff.outside).toBe(0);
    expect(await cheekCenter(page, 'left')).toEqual(left);
    const edit = calibrationButton(page, '위치 보정');
    await edit.press('Enter');
    await expect(calibrationButton(page, '왼쪽 볼')).toBeVisible();
    await calibrationButton(page, '적용').click();
    await expect(edit).toBeFocused();
    await page.mouse.move(750, 140);
    await expect(gaze).toBeVisible();
    await expect(editor).toHaveValue(action + '\n' + pullAction);
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

test('FR-18: an in-flow foreground portrait must not acquire the speaker’s eyes', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    await page.locator('main img').evaluate(img => {
      img.style.display = 'block';
      const front = img.cloneNode();
      front.alt = '앞 인물';
      front.style.marginTop = '-680px';
      front.style.objectPosition = '50% 100%';
      front.height = 600;
      front.style.background = 'black';
      img.after(front);
    });
    await expect(page.locator('[data-zone=left]')).toHaveCount(2);
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(0);
    const clip = {x: 340, y: 60, width: 95, height: 80};
    const neutral = await page.screenshot({clip});
    expect(await page.evaluate(() => document.elementFromPoint(380, 90).alt)).toBe('앞 인물');
    const gaze = page.locator('[data-zeta-gaze]');
    await page.mouse.move(710, 150);
    await page.waitForTimeout(300);
    expect(await changes(page, neutral, await page.screenshot({clip}), clip, clip)).toEqual({inside: 0, outside: 0});
    await expect(gaze).toHaveCount(0);
    const front = page.locator('img[alt="앞 인물"]');
    await front.evaluate(el => { el.style.marginLeft = '450px'; });
    await page.mouse.move(720, 155);
    await expect(gaze).toBeVisible();
    await front.evaluate(el => { el.style.marginLeft = '0px'; el.style.pointerEvents = 'none'; });
    await expect(gaze).toHaveCount(0);
    await expect(front).toHaveCSS('pointer-events', 'none');
    expect(await changes(page, neutral, await page.screenshot({clip}), clip, clip)).toEqual({inside: 0, outside: 0});
    // Overlap alone must not block a speaker painted above the other layer.
    await page.locator('img[alt="인물"]').evaluate(img => {
      Object.assign(img.style, {position: 'relative', zIndex: '1'});
    });
    await page.mouse.move(730, 160);
    await expect(gaze).toBeVisible();
    await expect(front).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

test('FR-18: a clipped portrait or a player control covering one eye suppresses gaze', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const image = page.locator('img[alt="인물"]');
    const gaze = page.locator('[data-zeta-gaze]');
    const clip = {x: 340, y: 60, width: 95, height: 80};
    for (const [portrait, width] of [[false, 370], [true, 370], [true, 361]]) {
      await image.evaluate((img, {portrait, width}) => {
        img.style.display = 'block';
        const cover = document.createElement('div');
        cover.id = 'cover';
        cover.style.cssText = 'display:block;margin-top:-680px;height:600px;overflow:hidden;background:black';
        cover.style.width = width + 'px';
        if (portrait) {
          const front = img.cloneNode();
          front.alt = '앞 인물';
          front.height = 600;
          front.style.background = 'black';
          cover.append(front);
        } else {
          const control = document.createElement('button');
          control.style.cssText = 'display:inline-block;width:100%;height:100%;background:black';
          cover.append(control);
        }
        img.after(cover);
      }, {portrait, width});
      await expect(page.locator('[data-zone=left]')).toHaveCount(portrait ? 2 : 1);
      await page.getByRole('button', toggle).click({modifiers: ['Shift']});
      await expect(page.locator('[data-zone]')).toHaveCount(0);
      expect(await image.evaluate(img => [367, 370, 383, 393].map(x => document.elementFromPoint(x, 90) === img)))
        .toEqual([false, width === 361, true, true]);
      const neutral = await page.screenshot({clip});
      await page.mouse.move(850, 150);
      await page.waitForTimeout(300);
      expect.soft(await changes(page, neutral, await page.screenshot({clip}), clip, clip),
        portrait ? 'clipped portrait' : 'player button').toEqual({inside: 0, outside: 0});
      expect.soft(await gaze.count()).toBe(0);
      await page.locator('#cover').evaluate(el => el.remove());
      await page.getByRole('button', toggle).click({modifiers: ['Shift']});
      await expect(page.locator('[data-zone=left]')).toHaveCount(1);
      await page.mouse.move(710, 150);
      await expect(gaze).toBeVisible();
    }
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

test('FR-18: switching dialogue wrappers retires the previous speaker with a shared editor', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    await page.locator('main').evaluate(main => {
      const img = main.querySelector('img');
      const other = img.cloneNode();
      other.alt = '둘째';
      other.style.cssText = 'position:fixed;left:430px;top:8px;object-fit:contain';
      img.after(other);
      main.append(main.querySelector('form'));
      const first = document.createElement('div');
      main.insertBefore(first, main.querySelector('section'));
      first.append(main.querySelector('section'));
      const second = first.cloneNode(true);
      second.querySelector('p').textContent = '둘째';
      second.hidden = true;
      first.after(second);
    });
    await expect(page.locator('[data-zone=left]')).toHaveCount(2);
    const active = name => page.locator('img[alt="' + name + '"] + [data-zeta-gaze]');
    await page.mouse.move(110, 150);
    await expect(active('인물')).toBeVisible();
    await page.locator('main > div').evaluateAll(([first, second]) => {
      first.hidden = true;
      second.hidden = false;
    });
    await expect(active('인물')).toHaveCount(0, {timeout: 2000});
    await page.mouse.move(130, 150);
    await expect(active('둘째')).toBeVisible();
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

test('FR-18: fractional srcset rounding retains gaze on a saved portrait', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const original = await cheekCenter(page, 'left');
    await calibrationButton(page, '위치 보정').click();
    await adjustCheek(page);
    await calibrationButton(page, '적용').click();
    await expect(page.locator('[data-zone=left]')).toBeVisible();
    const saved = await cheekCenter(page, 'left');
    expect(saved.y).toBeGreaterThan(original.y + 10);

    await context.route(room, route => route.fulfill({contentType: 'text/html',
      body: html.replace('src="https://assets-labs.zeta-ai.io/assets/actor.webp"',
        'srcset="https://assets-labs.zeta-ai.io/assets/actor.webp 2.5x"')}));
    await prepareCheeks(context);
    const dims = await page.locator('main img').evaluate(img => [img.naturalWidth, img.naturalHeight]);
    expect(dims).toEqual([460, 819]);
    expect((await cheekCenter(page, 'left')).y).toBeCloseTo(saved.y, 1);
    await expect(page.locator('[data-zeta-official-touch] iframe')).toHaveCount(0);
    const clip = {x: 340, y: 62, width: 95, height: 50};
    const before = await page.screenshot({clip});
    await page.mouse.move(710, 160);
    await expect(page.locator('[data-zeta-gaze]')).toBeVisible({timeout: 4000});
    await page.waitForTimeout(250);
    const diff = await changes(page, before, await page.screenshot({clip}), clip,
      {x: 362, y: 84, width: 45, height: 16});
    expect(diff.inside).toBeGreaterThan(0);
    expect(diff.outside).toBe(0);
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

// Seed only the private, throwaway test profile with pre-gaze v1 coordinates.
async function legacyCalibrations(context) {
  const page = await prepareCheeks(context);
  const detector = page.frames().find(frame => frame.url().endsWith('/src/character/detect.html'));
  const records = await detector.evaluate(async () => {
    const records = {};
    for (const [name, y] of [['actor', 326], ['other', 360], ['failed', 340]]) {
      const url = 'https://assets-labs.zeta-ai.io/assets/' + name + '.webp';
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
      const key = 'officialCalibration:v1:' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      records[key] = {
        width: 1152, height: 2048, faceWidth: 160, faceTop: 195,
        zones: [
          {part: 'hair', x: 565, y: 145, rx: 54, ry: 19},
          {part: 'left', x: 520, y, rx: 23, ry: 20},
          {part: 'right', x: 610, y: 298, rx: 23, ry: 20}
        ]
      };
    }
    await chrome.storage.local.set(records);
    return records;
  });
  return records;
}

test('FR-18 v1: delayed eyes cannot block input or override another save, blocked fetch preserves pixels', async () => {
  const context = await open('');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await legacyCalibrations(context);
    let calls = 0, failures = 0;
    await context.route('**/assets/*.webp', async route => {
      const request = route.request();
      if (request.resourceType() !== 'fetch') return route.fallback();
      if (request.url().endsWith('/failed.webp')) {
        failures++;
        return route.abort('failed');
      }
      calls++;
      await gate;
      return route.fallback();
    });
    const page = await prepareCheeks(context);
    const image = page.locator('main img'), gaze = page.locator('[data-zeta-gaze]');
    const editor = page.locator('textarea'), edit = calibrationButton(page, '위치 보정');
    const left = await cheekCenter(page, 'left');
    expect(left.y).toBeCloseTo(8 + 326 * 680 / 2048, 1);
    await editor.fill('원문');
    expect(calls).toBe(0);
    const detectors = () => page.frames().filter(frame => frame.url().endsWith('/src/character/detect.html'));
    expect(detectors()).toHaveLength(0);
    await page.mouse.move(700, 140);
    await expect.poll(() => calls).toBe(1);
    expect(detectors()).toHaveLength(1);
    const [detector] = detectors();
    await page.mouse.move(815, 180, {steps: 20});
    await page.mouse.click(left.x, left.y);
    await expect(editor).toHaveValue('원문\n' + action);
    await edit.press('Enter');
    await adjustCheek(page);
    await calibrationButton(page, '적용').click();
    await expect(edit).toBeFocused();
    const moved = await cheekCenter(page, 'left');
    expect(moved.y).toBeGreaterThan(left.y + 10);
    await edit.press('Enter');
    await expect(calibrationDialog(page)).toBeVisible();
    release();
    await page.keyboard.press('Escape');
    await page.mouse.move(735, 160);
    await expect(gaze).toBeVisible();
    expect(await cheekCenter(page, 'left')).toEqual(moved);
    expect(calls).toBe(1);

    await image.evaluate(img => { img.src = 'https://assets-labs.zeta-ai.io/assets/failed.webp'; });
    await expect(gaze).toHaveCount(0);
    await expect.poll(() => leftMarkerY(page)).toBeCloseTo(8 + 340 * 680 / 2048, 1);
    const clip = {x: 340, y: 60, width: 95, height: 80};
    const before = await page.screenshot({clip});
    await page.mouse.move(800, 150);
    await expect.poll(() => failures).toBe(1);
    await page.mouse.move(660, 170, {steps: 25});
    await expect(gaze).toHaveCount(0);
    expect(await changes(page, before, await page.screenshot({clip}), clip, clip)).toEqual({inside: 0, outside: 0});
    expect(failures).toBe(1);
    expect(detectors()).toHaveLength(1);
    expect(detectors()[0]).toBe(detector);
    await page.getByRole('button', toggle).press('Space');
    await expect.poll(() => detectors().length).toBe(0);
    await expect(editor).toHaveValue('원문\n' + action);
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { release(); await context.close(); }
});

test('FR-18 v1: scene round trip, srcset replacement and unique speaker discard stale requests', async () => {
  const context = await open('');
  const held = [];
  try {
    const records = await legacyCalibrations(context);
    const calls = [];
    await context.route('**/assets/*.webp', async route => {
      if (route.request().resourceType() !== 'fetch') return route.fallback();
      calls.push(route.request().url().split('/').pop());
      if (calls.length <= 2) await new Promise(resolve => held.push(resolve));
      await route.fallback();
    });
    const page = await prepareCheeks(context);
    const image = page.locator('img[alt="인물"]'), gaze = page.locator('[data-zeta-gaze]');
    await page.mouse.move(700, 145);
    await expect.poll(() => held.length).toBe(1);
    await page.locator('#line').evaluate(el => { el.textContent = '교체'; el.textContent = '첫 장면'; });
    held[0]();
    await page.mouse.move(709, 152);
    await expect.poll(() => held.length).toBe(2);
    await expect(gaze).toHaveCount(0);
    await image.evaluate(async img => {
      img.srcset = 'https://assets-labs.zeta-ai.io/assets/other.webp 1x';
      await img.decode();
    });
    await expect.poll(() => leftMarkerY(page)).toBeCloseTo(8 + 360 * 680 / 2048, 1);
    held[1]();
    await image.evaluate(img => {
      const second = img.cloneNode();
      second.removeAttribute('srcset');
      second.alt = '둘째';
      second.style.cssText = 'position:fixed;left:380px;top:0;object-fit:contain';
      img.after(second);
    });
    await expect(page.locator('[data-zone="left"]')).toHaveCount(2);
    await expect(gaze).toHaveCount(0);
    const speaker = page.locator('section p').first();
    await speaker.evaluate(el => el.textContent = '알 수 없음');
    await page.mouse.move(800, 140, {steps: 5});
    await expect(gaze).toHaveCount(0);
    expect(calls).toEqual(['actor.webp', 'actor.webp']);
    await speaker.evaluate(el => el.textContent = '인물');
    await page.mouse.move(750, 140);
    await expect(page.locator('img[alt="인물"] + [data-zeta-gaze]')).toBeVisible();
    await speaker.evaluate(el => el.textContent = '둘째');
    await expect(gaze).toHaveCount(0);
    await page.mouse.move(830, 180);
    await expect(page.locator('img[alt="둘째"] + [data-zeta-gaze]')).toBeVisible();
    await expect(gaze).toHaveCount(1);
    expect(calls).toEqual(['actor.webp', 'actor.webp', 'other.webp', 'actor.webp']);
    const detector = page.frames().find(frame => frame.url().endsWith('/src/character/detect.html'));
    const stored = await detector.evaluate(keys => chrome.storage.local.get(keys), Object.keys(records));
    expect(stored).toEqual(records);
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { for (const release of held) release(); await context.close(); }
});

for (const part of ['hair', 'left']) test('calibration patch clearance and recovery: ' + part, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const hair = part === 'hair';
    const button = name => calibrationButton(page, name);
    const marker = button(hair ? '머리' : '왼쪽 볼');
    const apply = button('적용');
    const status = calibrationDialog(page).locator('output');
    const move = async dy => {
      const box = await marker.boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + dy, {steps: 5});
      await page.mouse.up();
    };
    await button('위치 보정').click();
    if (hair) {
      await move(66);
      await expect(apply).toBeDisabled();
      await expect(status).toContainText('머리');
      await move(-63);
    } else {
      await button('전체 보기').click();
      const board = await calibrationDialog(page).locator('canvas').boundingBox();
      const box = await marker.boundingBox();
      await move(board.y + board.height - box.y);
      await expect(apply).toBeDisabled();
      await expect(status).toContainText('가장자리');
      // One source pixel is still less than one CSS pixel at this scale.
      await marker.press('ArrowUp');
      await expect(apply).toBeDisabled();
      await expect(status).toContainText('볼');
      for (let i = 0; i < 5; i++) await marker.press('ArrowUp');
      await expect(apply).toBeEnabled();
      await page.locator('main img').evaluate(img => { img.height = 300; });
      await expect(apply).toBeDisabled();
      await page.locator('main img').evaluate(img => { img.height = 680; });
    }
    await expect(apply).toBeEnabled();
    await apply.click();
    await expect(page.locator('[data-zone]')).toHaveCount(3);
    const saved = await cheekCenter(page, part);
    await button('위치 보정').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-zone]')).toHaveCount(3);
    expect(await cheekCenter(page, part)).toEqual(saved);
    if (!hair) {
      const image = page.locator('main img');
      await image.evaluate(img => { img.height = 300; });
      await expect(page.locator('[data-zone=left]')).toHaveCount(0);
      const rect = await image.boundingBox();
      await page.mouse.move(rect.x + rect.width / 2 + (saved.x - rect.x - rect.width / 2) * 300 / 680,
        rect.y + (saved.y - rect.y) * 300 / 680);
      await expect(page.locator('[data-hand]')).toHaveCount(0);
      await image.evaluate(img => { img.height = 680; });
      await expect(page.locator('[data-zone=left]')).toBeVisible();
    }
    await page.mouse.move(saved.x, saved.y);
    await expect(page.locator('[data-hand]')).toBeVisible();
    await touch(page, saved, part);
    await expect(page.locator('textarea')).toHaveValue(hair ? hairAction : action);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('calibration srcset 2x: detected markers, edit, restore and hit the same spot', async () => {
  const context = await open('');
  try {
    let density = 2;
    await context.route(room, route => route.fulfill({contentType: 'text/html',
      body: density === 1 ? html : html.replace('src="https://assets-labs.zeta-ai.io/assets/actor.webp"',
        'srcset="https://assets-labs.zeta-ai.io/assets/actor.webp 2x"')}));
    const page = await prepareCheeks(context);
    await expect(page.locator('main img')).toHaveJSProperty('naturalWidth', 576);
    const before = await cheekCenter(page, 'left');
    await calibrationButton(page, '위치 보정').click();
    await expect(calibrationDialog(page).locator('[data-part]:visible')).toHaveCount(3);
    await adjustCheek(page);
    await calibrationButton(page, '적용').click();
    await expect(page.locator('[data-zone=left]')).toBeVisible();
    const saved = await cheekCenter(page, 'left');
    expect(saved.y).toBeGreaterThan(before.y + 10);
    for (density of [1, 2]) {
      await prepareCheeks(context);
      await expect(page.locator('main img')).toHaveJSProperty('naturalWidth', 1152 / density);
      expect(await cheekCenter(page, 'left')).toEqual(saved);
      await expect(page.locator('[data-zeta-official-touch] iframe')).toHaveCount(0);
    }
    await touch(page, saved, 'left');
    await expect(page.locator('textarea')).toHaveValue(action);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');

    // Same URL and natural dimensions as the 2x sprite, but a different bitmap.
    const blank = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 576;
      canvas.height = 1024;
      return canvas.toDataURL().split(',')[1];
    });
    density = 1;
    await context.route('**/actor.webp', route => route.fulfill({
      contentType: 'image/png', body: Buffer.from(blank, 'base64')
    }));
    await page.goto(room);
    await expect(page.locator('main img')).toHaveJSProperty('naturalWidth', 576);
    await expect(calibrationButton(page, '영역 지정')).toBeVisible();
    await expect(page.locator('[data-zeta-official-touch] iframe')).toHaveCount(1);
  } finally { await context.close(); }
});

test('calibration during draft confirmation does not report a scene change', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'left');
    const edit = await calibrationButton(page, '위치 보정').boundingBox();
    const cdp = await context.newCDPSession(page);
    await page.mouse.move(x, y);
    await editDuringConfirmation(page, cdp, async () => {
      await page.mouse.click(edit.x + edit.width / 2, edit.y + edit.height / 2);
      await expect(calibrationDialog(page)).toBeVisible();
    });
    await expect(page.locator('textarea')).toHaveValue(action);
    await page.keyboard.press('Escape');
    await expect(calibrationDialog(page)).toHaveCount(0);
    await expect(page.locator('[data-zeta-official-touch] output[role=status]')).toBeEmpty({timeout: 500});
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

for (const overlap of [true, false]) test('calibration: pending second actor, overlap=' + overlap, async () => {
  const context = await open('');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    const page = await prepareCheeks(context);
    const before = await cheekCenter(page, 'left');
    await calibrationButton(page, '위치 보정').click();
    await adjustCheek(page);
    await calibrationButton(page, '적용').click();
    await expect(page.locator('[data-zone=left]')).toBeVisible();
    const saved = await cheekCenter(page, 'left');
    await prepareCheeks(context);
    await expect(page.locator('[data-zeta-official-touch] iframe')).toHaveCount(0);
    let waiting = false;
    await context.route('**/other.webp', async route => {
      if (route.request().resourceType() === 'fetch') {
        waiting = true;
        await gate;
      }
      await route.fulfill({path: path.resolve('assets/characters/base.webp'), contentType: 'image/webp'});
    });
    await page.locator('main img').evaluate((img, offset) => {
      const other = img.cloneNode();
      other.alt = '인물 B';
      other.src = 'https://assets-labs.zeta-ai.io/assets/other.webp';
      other.style.cssText = 'position:fixed;object-fit:contain';
      other.style.left = offset === null ? '430px' : '8px';
      other.style.top = offset === null ? '0px' : 8 + offset + 'px';
      Object.assign(img.style, {position: 'relative', zIndex: '1'});
      img.after(other);
    }, overlap ? saved.y - before.y : null);
    await expect.poll(() => waiting).toBe(true);
    expect(await cheekCenter(page, 'left')).toEqual(saved);
    await page.mouse.move(saved.x, saved.y);
    if (overlap) {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(page.locator('[data-hand]')).toHaveCount(0);
      await touch(page, saved, 'left');
      await expect(page.locator('textarea')).toHaveValue('');
      await page.mouse.down();
      expect(await page.evaluate(() => window.lastPress.defaultPrevented)).toBe(false);
      release();
      await expect(page.locator('[data-zone=left]')).toHaveCount(2);
      await page.mouse.up();
      await touch(page, saved, 'left');
      await expect(page.locator('[data-hand]')).toHaveCount(0);
      await expect(page.locator('textarea')).toHaveValue('');
      await expect(page.locator('body')).toHaveAttribute('data-progress', '3');
      await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
      return;
    }
    await expect(page.locator('[data-hand]')).toBeVisible();
    await touch(page, saved, 'left');
    await expect(page.locator('textarea')).toHaveValue(action, {timeout: 2000});
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    release();
    await expect(page.locator('[data-zone=left]')).toHaveCount(2);
    await expect(page.locator('textarea')).toHaveValue(action);
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { release(); await context.close(); }
});

test('calibration: a clipped second cheek still makes an overlap ambiguous', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const {x, y} = await cheekCenter(page, 'left');
    await page.locator('main img').evaluate(img => {
      const back = img.cloneNode();
      back.alt = '인물 B';
      // Both cheek centres coincide. The rear cheek lacks top padding for its patch.
      back.style.cssText = 'position:fixed;left:8px;top:102px;object-fit:contain;object-position:50% -94px';
      img.style.cssText = 'position:relative;z-index:1;object-fit:contain';
      img.before(back);
    });
    await expect(page.getByText(/인식 완료 · 2명/)).toBeVisible();
    await page.mouse.move(x, y);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page.locator('[data-hand]')).toHaveCount(0);
    await page.mouse.click(x, y);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '1');
    await page.mouse.down();
    await page.mouse.move(x + 12, y, {steps: 4});
    await page.mouse.up();
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T48: moving the face boundary enables the corrected hair in the packaged player', async ({}, info) => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const dialog = calibrationDialog(page);
    const line = dialog.getByRole('slider', {name: '얼굴 보호선'});
    const apply = calibrationButton(page, '적용');
    const editor = page.locator('textarea');
    await editor.fill('원문');
    const before = await cheekCenter(page, 'hair');
    await calibrationButton(page, '위치 보정').click();
    const dragY = async (element, dy) => {
      const {x, y, width, height} = await element.boundingBox();
      await page.mouse.move(x + width / 2, y + height / 2);
      await page.mouse.down();
      await page.mouse.move(x + width / 2, y + height / 2 + dy, {steps: 4});
      await page.mouse.up();
    };
    await dragY(calibrationButton(page, '머리'), 40);
    await expect(apply).toBeDisabled();
    await expect(dialog.locator('output')).toContainText('보호선');
    await dragY(line.locator('span'), 45);
    await expect(apply).toBeEnabled();
    await dialog.screenshot({path: info.outputPath('boundary.png')});
    const saved = await line.getAttribute('aria-valuenow');
    await apply.click();
    await expect(dialog).toHaveCount(0);
    await expect(editor).toHaveValue('원문');
    await calibrationButton(page, '위치 보정').click();
    await expect(line).toHaveAttribute('aria-valuenow', saved);
    await page.keyboard.press('Escape');
    const after = await cheekCenter(page, 'hair');
    expect(after.y).toBeGreaterThan(before.y);
    await touch(page, after, 'hair');
    await expect(editor).toHaveValue('원문\n' + hairAction);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T49: shrinking a detected cheek changes the packaged hit area without advancing', async ({}, info) => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea');
    await editor.fill('원문');
    const cheek = page.locator('[data-zone="left"]');
    const before = await cheek.boundingBox();
    const centre = await cheekCenter(page, 'left');
    const hand = page.locator('[data-hand]');
    const edge = () => page.mouse.move(centre.x - before.width * .35, centre.y);
    await edge();
    await expect(hand).toBeVisible();
    await calibrationButton(page, '위치 보정').click();
    await calibrationButton(page, '왼쪽 볼 크기').click();
    await calibrationDialog(page).getByRole('slider', {name: '왼쪽 볼 가로'}).press('Home');
    await calibrationDialog(page).screenshot({path: info.outputPath('cheek.png')});
    await calibrationButton(page, '적용').click();
    await expect(cheek).toBeVisible();
    expect((await cheek.boundingBox()).width).toBeCloseTo(before.width / 4, 1);
    await page.mouse.move(centre.x, centre.y);
    await expect(hand).toBeVisible();
    await edge();
    await expect(hand).toHaveCount(0);
    await expect(editor).toHaveValue('원문');
    await touch(page, centre, 'left');
    await expect(editor).toHaveValue('원문\n' + action);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('calibration: fractional movement updates hair clearance without resizing', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    await calibrationButton(page, '위치 보정').click();
    const hair = calibrationButton(page, '머리');
    const apply = calibrationButton(page, '적용');
    for (let i = 0; i < 60 && await apply.isEnabled(); i++) await hair.press('ArrowDown');
    await expect(apply).toBeDisabled();
    await hair.press('ArrowUp');
    await expect(apply).toBeEnabled();
    // The detected forehead has no fixed subpixel phase. Anchor the hair at
    // the image top, then leave 4 source pixels (1.328 CSS px) of clearance.
    // Translating by .3 moves the image past the rounded patch's top edge.
    await calibrationButton(page, '전체 보기').click();
    const board = await calibrationDialog(page).locator('canvas').boundingBox();
    const marker = await hair.boundingBox();
    const x = marker.x + marker.width / 2;
    await page.mouse.move(x, marker.y + marker.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, board.y, {steps: 4});
    await page.mouse.up();
    await expect(apply).toBeDisabled();
    for (let i = 0; i < 4; i++) await hair.press('ArrowDown');
    await expect(apply).toBeEnabled();
    const translate = dy => page.locator('main img').evaluate((img, y) => {
      img.style.transform = 'translateY(' + y + 'px)';
    }, dy);
    await translate(.3);
    await expect(apply).toBeDisabled();
    await translate(0);
    await expect(apply).toBeEnabled();
    await page.keyboard.press('Escape');
  } finally { await context.close(); }
});

test('calibration: oversized DPR 4 patch directs the user to draw a smaller region', async () => {
  const context = await open('', extension, 4);
  try {
    const page = await prepareCheeks(context);
    await calibrationButton(page, '위치 보정').click();
    const draw = async inset => {
      await calibrationButton(page, '다시 지정').click();
      const rect = await calibrationDialog(page).locator('canvas').boundingBox();
      await page.mouse.move(rect.x + inset, rect.y + 25);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width - inset, rect.y + 190, {steps: 5});
      await page.mouse.up();
    };
    await draw(1);
    await expect(calibrationButton(page, '적용')).toBeDisabled();
    await expect(calibrationDialog(page).locator('output')).toContainText('더 작게');
    await draw(40);
    await expect(calibrationButton(page, '적용')).toBeEnabled();
    await page.keyboard.press('Escape');
  } finally { await context.close(); }
});

test('calibration and FR-18: simultaneous 1x and 2x copies update in both directions and on reload', async ({}, info) => {
  const context = await open('');
  try {
    const setup = async () => {
      const page = await prepareCheeks(context);
      await page.locator('main img').evaluate(img => {
        const other = img.cloneNode();
        other.removeAttribute('src');
        other.srcset = img.src + ' 2x';
        other.alt = '복사본';
        other.style.cssText = 'position:fixed;left:430px;top:8px;object-fit:contain';
        img.after(other);
      });
      await expect(page.locator('[data-zone=left]')).toHaveCount(2);
      expect(await page.locator('main img').evaluateAll(nodes => nodes.map(n => n.naturalWidth))).toEqual([1152, 576]);
      return page;
    };
    const page = await setup();
    const centers = () => page.locator('[data-zone=left]').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      return {x: box.x + box.width / 2, y: box.y + box.height / 2};
    }));
    let saved = await centers();
    for (const name of ['1. 인물', '2. 복사본']) {
      await calibrationButton(page, '위치 보정').click();
      await calibrationButton(page, name).click();
      await adjustCheek(page);
      await calibrationButton(page, '적용').click();
      await expect(page.locator('[data-zone=left]')).toHaveCount(2);
      const next = await centers();
      expect(next[0].y).toBeGreaterThan(saved[0].y + 10);
      expect(next[0].y).toEqual(next[1].y);
      saved = next;
    }
    await touch(page, saved[1], 'left');
    await expect(page.locator('textarea')).toHaveValue('*복사본의 볼을 손가락으로 콕 찌른다.*');
    await setup();
    expect(await centers()).toEqual(saved);
    await expect(page.locator('[data-zeta-official-touch] iframe')).toHaveCount(0);
    let requests = 0;
    context.on('request', request => {
      if (request.resourceType() === 'fetch' && request.url().endsWith('/actor.webp')) requests++;
    });
    const gaze = page.locator('[data-zeta-gaze]');
    const speaker = page.locator('section p').first();
    // Keep the diagnostic hair and cheek outlines out of the pixel comparison.
    const toggleMarkers = () => page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await toggleMarkers();
    await expect(page.locator('[data-zone]')).toHaveCount(0);
    const measurements = {};
    for (const [name, offset] of [['복사본', 422], ['인물', 0]]) {
      await speaker.evaluate((node, text) => { node.textContent = text; }, name);
      await expect(gaze).toHaveCount(0);
      const clip = {x: 340 + offset, y: 60, width: 95, height: 80};
      const before = await page.screenshot({clip});
      await page.mouse.move(100 + offset, 150);
      await expect(page.locator('img[alt="' + name + '"] + [data-zeta-gaze]')).toBeVisible();
      await expect(gaze).toHaveCount(1);
      await page.waitForTimeout(250);
      const patch = {x: 363 + offset, y: 85, width: 43, height: 14};
      const diff = await changes(page, before, await page.screenshot({clip}), clip, patch);
      expect(diff.inside).toBeGreaterThan(0);
      expect(diff.outside, name + " " + JSON.stringify(diff.firstOutside)).toBe(0);
      measurements[name] = diff;
      expect(requests).toBe(1);
    }
    await toggleMarkers();
    await expect(page.locator('[data-zone=left]')).toHaveCount(2);
    expect(await centers()).toEqual(saved);
    await writeFile(info.outputPath('copies.json'), JSON.stringify(measurements));
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await touch(page, saved[0], 'left');
    await expect(page.locator('textarea')).toHaveValue(action);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

for (const selector of ['main img', 'main']) test('calibration: CSS scale blocks unsafe patches on ' + selector, async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const target = page.locator(selector);
    const scale = transform => target.evaluate((node, value) => { node.style.transform = value; }, transform);
    await scale('scale(1.1)');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    for (const part of ['hair', 'left']) {
      const {x, y} = await cheekCenter(page, part);
      await page.mouse.move(x, y);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(page.locator('[data-hand]')).toHaveCount(0);
      await page.mouse.down();
      expect(await page.evaluate(() => window.lastPress.defaultPrevented)).toBe(false);
      await page.mouse.move(x + 8, y);
      await page.mouse.up();
    }
    await expect(page.locator('textarea')).toHaveValue('');
    await calibrationButton(page, '위치 보정').click();
    const apply = calibrationButton(page, '적용');
    await expect(apply).toBeDisabled();
    await expect(calibrationDialog(page).locator('output')).toContainText('이미지 효과');
    await scale('translateY(2px)');
    await expect(apply).toBeEnabled();
    await scale('scale(1.1)');
    await expect(apply).toBeDisabled();
    await scale('none');
    await expect(apply).toBeEnabled();
    await apply.click();
    await expect(page.locator('[data-zone=left]')).toBeVisible();
    await touch(page, await cheekCenter(page, 'left'), 'left');
    await expect(page.locator('textarea')).toHaveValue(action);
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('calibration: partial detection announces manual placement before opening the actor picker', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    await context.route('**/other.webp', route => route.request().resourceType() === 'fetch'
      ? route.fulfill({status: 404})
      : route.fulfill({path: path.resolve('assets/characters/base.webp'), contentType: 'image/webp'}));
    await page.locator('main img').evaluate(img => {
      const other = img.cloneNode();
      other.alt = '다른 인물';
      other.src = 'https://assets-labs.zeta-ai.io/assets/other.webp';
      other.style.cssText = 'position:fixed;left:430px;top:8px;object-fit:contain';
      img.after(other);
    });
    const toggleButton = page.getByRole('button', toggle);
    await expect(toggleButton).toHaveAttribute('aria-description', /2명 중 1명은 영역 지정/);
    await expect(page.locator('[data-zeta-official-touch] output[role=status]')).toContainText('위치 보정에서 영역 지정');
    await calibrationButton(page, '위치 보정').click();
    await calibrationButton(page, '2. 다른 인물 · 영역 지정').click();
    await expect(calibrationDialog(page)).toContainText('드래그');
    await page.keyboard.press('Escape');
    await page.locator('img[alt="다른 인물"]').evaluate(img => img.remove());
    await expect(toggleButton).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
    await expect(page.locator('[data-zeta-official-touch] output[role=status]')).toBeEmpty();
  } finally { await context.close(); }
});

const shadowFilter = px => 'drop-shadow(rgba(0, 0, 0, 0.15) 0px ' + px + 'px ' + px + 'px)';

async function officialShadow(image, px) {
  await image.evaluate((img, filter) => {
    const stack = document.createElement('div');
    stack.style.cssText = 'isolation:isolate;filter:brightness(0.6);pointer-events:none';
    img.before(stack);
    stack.append(img);
    Object.assign(img.style, {filter, mixBlendMode: 'plus-lighter', pointerEvents: 'none'});
  }, shadowFilter(px));
}

test('official VN shadow: browser zoom permits layout rounding and still rejects a resized patch', async ({}, info) => {
  const helper = info.outputPath('zoom-helper');
  await mkdir(helper, {recursive: true});
  // Only this temporary profile needs a worker to set Chrome's browser zoom.
  await writeFile(path.join(helper, 'manifest.json'), JSON.stringify({
    manifest_version: 3, name: 'Zoom test helper', version: '1.0',
    permissions: ['tabs'], background: {service_worker: 'zoom.js'}
  }));
  await writeFile(path.join(helper, 'zoom.js'), '');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', viewport: null,
    args: ['--disable-extensions-except=' + helper, '--load-extension=' + helper]
  });
  try {
    const page = context.pages()[0];
    const url = 'https://layout.test/';
    await page.route(url, route => route.fulfill({contentType: 'text/html', body: '<!doctype html>'}));
    await page.goto(url);
    const initialDensity = await page.evaluate(() => devicePixelRatio);
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    await worker.evaluate(async url => {
      const [tab] = await chrome.tabs.query({url});
      await chrome.tabs.setZoom(tab.id, 1.1);
    }, url);
    await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBeCloseTo(initialDensity * 1.1);
    await page.setContent('<body style="margin:0"><div style="position:relative;isolation:isolate">' +
      '<img style="width:128px;height:128px;object-fit:contain;mix-blend-mode:plus-lighter;filter:' + shadowFilter(4) + '"></div>');
    await page.addScriptTag({path: path.join(extension, 'src/zeta/official-touch-surface.js')});
    const result = await page.evaluate(async () => {
      const bitmap = document.createElement('canvas');
      bitmap.width = bitmap.height = 128;
      const image = document.querySelector('img');
      image.src = bitmap.toDataURL();
      await image.decode();
      const source = {x: 0, y: 0, width: 128, height: 128};
      const patch = {left: 30, top: 32, width: 59, height: 31};
      const surface = ZetaOfficialTouchSurface.openSurface({image, zone: {source, faceWidth: 96}, patch});
      try {
        const shown = surface.publish();
        const measured = surface.ctx.canvas.getBoundingClientRect();
        surface.ctx.canvas.style.width = '60px';
        return {shown, resized: surface.publish(), width: measured.width, height: measured.height};
      } finally {
        surface.dispose();
      }
    });
    expect(result.shown).toBe(true);
    expect(result.resized).toBe(false);
    expect(Math.abs(result.width - 59)).toBeLessThan(.0625);
    expect(Math.abs(result.height - 31)).toBeLessThan(.0625);
  } finally { await context.close(); }
});

test('official VN shadow: the replacement fades into the original without a dark edge', async () => {
  const browser = await chromium.launch({channel: 'chromium'});
  try {
    const page = await browser.newPage({viewport: {width: 128, height: 128}});
    await page.setContent('<body style="margin:0;background:black"><div style="position:relative;isolation:isolate">' +
      '<img style="width:128px;height:128px;object-fit:contain;mix-blend-mode:plus-lighter;filter:' + shadowFilter(4) + '"></div>');
    await page.addScriptTag({path: path.join(extension, 'src/zeta/official-touch-surface.js')});
    const patch = await page.evaluate(async () => {
      const bitmap = document.createElement('canvas');
      bitmap.width = bitmap.height = 128;
      const ink = bitmap.getContext('2d');
      ink.fillStyle = 'rgb(64, 64, 64)';
      ink.fillRect(0, 0, 128, 128);
      const image = document.querySelector('img');
      image.src = bitmap.toDataURL();
      await image.decode();
      const zone = {x: 64, y: 64, rx: 24, ry: 24, faceWidth: 96,
        source: {x: 0, y: 0, width: 128, height: 128}};
      const surface = globalThis.ZetaOfficialTouchSurface.openSurface({image, zone});
      surface.ctx.drawImage(surface.texture, 0, 0);
      if (!surface.publish()) throw new Error('Unable to publish a shadow patch');
      window.surface = surface;
      return {left: surface.left, top: surface.top, extent: surface.width};
    });
    async function readPixels() {
      const png = await page.screenshot();
      return page.evaluate(async ({encoded, left, top, extent}) => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + encoded;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const red = (x, y) => ctx.getImageData(x, y, 1, 1).data[0];
        return {
          corner: red(left + 1, top + 1),
          edge: Array.from({length: 8}, (_, i) => red(left + i - 1, top + extent / 2)),
          center: red(left + extent / 2, top + extent / 2)
        };
      }, {encoded: png.toString('base64'), ...patch});
    }
    const identical = await readPixels();
    expect(Math.abs(identical.corner - 64)).toBeLessThanOrEqual(2);
    expect(identical.edge.every(value => Math.abs(value - 64) <= 2)).toBe(true);

    await page.evaluate(() => {
      const {ctx} = window.surface;
      ctx.fillStyle = 'rgb(192, 192, 192)';
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    });
    const contrasting = await readPixels();
    expect(contrasting.edge[0]).toBe(64);
    expect(Math.max(...contrasting.edge.slice(1).map((value, i) => value - contrasting.edge[i]))).toBeLessThan(30);
    expect(contrasting.center).toBe(192);
    await page.evaluate(() => window.surface.dispose());
    expect(await readPixels()).toEqual({corner: 64, edge: Array(8).fill(64), center: 64});
  } finally {
    await browser.close();
  }
});

test('official VN shadow: the gaze crop matches a fresh patch as pixel alignment changes', async () => {
  const browser = await chromium.launch({channel: 'chromium'});
  try {
    const page = await browser.newPage({viewport: {width: 160, height: 160}, deviceScaleFactor: 2});
    const clip = {x: 0, y: 0, width: 160, height: 160};
    await page.setContent('<body style="margin:0;background:white"><div style="position:relative;isolation:isolate">' +
      '<img style="position:absolute;left:10.25px;top:10.25px;width:128px;height:128px;' +
      'object-fit:contain;mix-blend-mode:plus-lighter;filter:' + shadowFilter(4) + '"></div>');
    await page.addScriptTag({path: path.join(extension, 'src/zeta/official-touch-surface.js')});
    await page.evaluate(async () => {
      const bitmap = document.createElement('canvas');
      bitmap.width = bitmap.height = 256;
      const ink = bitmap.getContext('2d');
      ink.fillStyle = '#844783';
      ink.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 246; i += 6) {
        ink.fillStyle = '#4f264d';
        ink.fillRect(0, i, 256, 2);
        ink.fillStyle = '#de78cf';
        ink.fillRect(i, 0, 2, 256);
      }
      const image = document.querySelector('img');
      image.src = bitmap.toDataURL();
      await image.decode();
    });
    const before = await page.screenshot();
    const openPatch = () => page.evaluate(() => {
      const image = document.querySelector('img');
      const source = image.getBoundingClientRect();
      const patch = {left: source.left + 36, top: source.top + 35, width: 56, height: 36};
      const surface = globalThis.ZetaOfficialTouchSurface.openSurface({
        image, zone: {source, faceWidth: 80}, patch, overlay: true, edgeFeather: 2
      });
      // With the iris displacement at rest, every replacement pixel should
      // match the original even though the patch and shadow are composited.
      if (!surface?.publish()) throw new Error('Unable to publish the gaze patch');
      window.surface = surface;
      return document.querySelector('img + div').getBoundingClientRect().toJSON();
    });
    const patchBounds = await openPatch();
    await expect(page.locator('img + div canvas')).toHaveCount(2);
    const patchDiff = await changes(page, before, await page.screenshot(), clip, patchBounds);
    expect(patchDiff.inside).toBe(0);
    await page.evaluate(() => window.surface.dispose());
    expect(await changes(page, before, await page.screenshot(), clip, clip)).toEqual({inside: 0, outside: 0});

    const movePortrait = transform => page.evaluate(transform => {
      document.querySelector('img').style.transform = transform;
      const surface = window.surface;
      if (!surface.offset()) throw new Error('Unable to follow the translated portrait');
      const {ctx} = surface;
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      if (!surface.publish()) throw new Error('Unable to publish the translated patch');
    }, transform);
    await openPatch();
    await movePortrait('translate(.3px, .3px)');
    const followed = await page.screenshot();
    await page.evaluate(() => window.surface.dispose());
    const shiftedBounds = await openPatch();
    const recreated = await page.screenshot();
    expect((await changes(page, recreated, followed, clip, shiftedBounds)).inside).toBe(0);
    await movePortrait('');
    expect((await changes(page, before, await page.screenshot(), clip, patchBounds)).inside).toBe(0);
  } finally {
    await browser.close();
  }
});

test('official VN shadow: calibration, T44 gaze and pull preserve the sprite effect', async () => {
  const context = await open('');
  try {
    const {page, image, a} = await reactionScene(context);
    const editor = page.locator('textarea');
    const body = page.locator('body');
    const gaze = page.locator('[data-zeta-gaze]');
    await officialShadow(image, 4);
    await calibrationButton(page, '위치 보정').click();
    const apply = calibrationButton(page, '적용');
    await expect(apply).toBeEnabled({timeout: 2000});
    await apply.click();
    await expect(calibrationDialog(page)).toHaveCount(0);
    const clip = {x: 360, y: 146, width: 210, height: 150};
    const eyes = {x: 426, y: 205, width: 90, height: 20};
    const capture = () => page.screenshot({clip});
    const before = await capture();
    await page.mouse.move(900, 214);
    await expect(gaze).toBeVisible();
    await expect(gaze.locator('..')).toHaveCSS('filter', shadowFilter(4));
    await expect(gaze.locator('..')).toHaveCSS('mix-blend-mode', 'plus-lighter');
    await page.waitForTimeout(310);
    const diff = await changes(page, before, await capture(), clip, eyes, 'x');
    expect(diff.offsets.map(Math.sign)).toEqual([1, 1]);
    expect(diff.outside).toBe(0);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 12, a.y);
    const cheek = page.locator('main img + div');
    await expect(cheek).toBeVisible();
    await expect(cheek).toHaveCSS('filter', shadowFilter(4));
    await page.mouse.up();
    await expect(editor).toHaveValue(pullAction);
    await expect(cheek).toHaveCount(0);
    await page.mouse.move(-10, -10);
    await expect(image).toHaveCSS('mask-image', 'none');
    await expect(image).toHaveCSS('filter', shadowFilter(4));
    const stack = image.locator('..');
    await expect(stack).toHaveCSS('filter', 'brightness(1)');
    expect((await changes(page, before, await capture(), clip, clip)).inside).toBeGreaterThan(0);
    await page.getByRole('button', toggle).click();
    await expect(stack).toHaveCSS('filter', 'brightness(0.6)');
    expect(await changes(page, before, await capture(), clip, clip)).toEqual({inside: 0, outside: 0});
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
    await expect(body).toHaveAttribute('data-progress', '0');
  } finally { await context.close(); }
});

test('official VN shadow: reject unsafe filters and retire stale hair or gaze patches', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const image = page.locator('main img');
    const filter = value => image.evaluate((img, value) => { img.style.filter = value; }, value);
    const canvas = page.locator('main canvas');
    const editor = page.locator('textarea');
    await editor.fill('원문');
    await officialShadow(image, 25);
    await page.mouse.move(715, 250);
    await expect(page.locator('[data-zeta-gaze]')).toBeVisible();
    await filter('brightness(0.65) blur(1px)');
    await expect(canvas).toHaveCount(0);
    await calibrationButton(page, '위치 보정').click();
    const apply = calibrationButton(page, '적용');
    await expect(apply).toBeDisabled();
    for (const value of ['none', shadowFilter(26), 'blur(1px)', 'drop-shadow(0px 1px 2px black)']) {
      await filter(shadowFilter(4));
      await expect(apply).toBeEnabled();
      await filter(value);
      await expect(apply).toBeDisabled();
    }
    await calibrationButton(page, '취소').click();
    const hair = await cheekCenter(page, 'hair');
    await page.mouse.move(hair.x, hair.y);
    await page.mouse.down();
    expect(await page.evaluate(() => window.lastPress.defaultPrevented)).toBe(false);
    await page.mouse.up();
    await filter(shadowFilter(4));
    await page.mouse.move(hair.x, hair.y);
    await page.mouse.down();
    await page.mouse.move(hair.x + 8, hair.y);
    await expect(page.locator('main img + div')).toHaveCSS('filter', shadowFilter(4));
    await filter(shadowFilter(25));
    await expect(canvas).toHaveCount(0);
    await page.mouse.up();
    await expect(image).toHaveCSS('mask-image', 'none');
    await expect(editor).toHaveValue('원문');
    // Keep the immediate retry and also force a native selection drag:
    // crossing a passive image can leave exactly its node selected.
    const next = await cheekCenter(page, 'hair');
    async function stroke(held = false) {
      await page.mouse.move(next.x, next.y);
      await expect(page.locator('[data-hand=open]')).toBeVisible();
      await page.mouse.down();
      // On macOS a quick move starts a new selection instead of dragging it.
      if (held) await page.waitForTimeout(400);
      await page.mouse.move(next.x + 8, next.y, {steps: 4});
    }
    async function releaseStroke() {
      await expect(page.locator('main img + div')).toHaveCSS('filter', shadowFilter(25));
      await expect(image).toHaveCSS('mask-image', /gradient/);
      await page.mouse.up();
      await expect(editor).toHaveValue('원문\n' + hairAction);
      await expect(canvas).toHaveCount(0);
      await expect(image).toHaveCSS('mask-image', 'none');
    }
    await stroke();
    await releaseStroke();
    await editor.fill('원문');
    await image.evaluate(img => {
      const range = document.createRange();
      range.selectNode(img);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      document.querySelector('main').addEventListener('dragstart', event => {
        setTimeout(() => { document.body.dataset.blocked = String(event.defaultPrevented); }, 0);
      });
    });
    await stroke(true);
    await expect(page.locator('body')).toHaveAttribute('data-blocked', 'true');
    await releaseStroke();
    // The same press on a selection including dialogue belongs to the browser.
    await editor.fill('원문');
    await page.evaluate(() => {
      delete document.body.dataset.blocked;
      getSelection().selectAllChildren(document.querySelector('main'));
    });
    await stroke(true);
    await page.mouse.up();
    await expect(page.locator('body')).toHaveAttribute('data-blocked', 'false', {timeout: 2000});
    await expect(editor).toHaveValue('원문');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

async function shadowStage(page) {
  await page.setViewportSize({width: 956, height: 704});
  await page.goto(room);
  await page.evaluate(filter => {
    const stage = document.querySelector('main');
    const img = stage.querySelector('img');
    const second = img.cloneNode();
    second.alt = '둘째';
    second.src = 'https://assets-labs.zeta-ai.io/assets/other.webp';
    stage.style.cssText = 'position:relative;width:440px;height:704px;background:black;margin:auto;overflow:hidden';
    document.body.style.margin = '0';
    for (const [i, sprite] of [img, second].entries()) {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:absolute;top:0;left:' + (i ? 132 : -48) +
        'px;isolation:isolate;filter:brightness(0.6);pointer-events:none';
      Object.assign(sprite.style, {width:'356px',height:'634px',objectPosition:'50% 100%',
        mixBlendMode:'plus-lighter',filter,pointerEvents:'none'});
      wrap.append(sprite);
      stage.append(wrap);
    }
    const catcher = document.createElement('div');
    catcher.id = 'stage-input';
    catcher.style.cssText = 'position:absolute;inset:0;z-index:0';
    stage.append(catcher);
    document.body.dataset.progress = '0';
    catcher.onclick = () => document.body.dataset.progress++;
    const dialogue = document.querySelector('section');
    dialogue.style.cssText = 'position:absolute;bottom:0;z-index:2';
    dialogue.querySelectorAll('p').forEach(p => p.remove());
  }, shadowFilter(4));
}

for (const prefix of ['', '이'.repeat(80)]) test('T52: consecutive strokes distinguish actor names' +
  (prefix ? ' with a shared 80-character prefix' : ''), async () => {
  const context = await open('', extension, 2);
  try {
    const page = context.pages()[0];
    await shadowStage(page);
    const names = [prefix + '인물', prefix + '둘째'];
    await page.locator('main img').evaluateAll((images, labels) => {
      images.forEach((image, index) => { image.alt = labels[index]; });
    }, names);
    await page.locator('section').evaluate((section, name) => {
      const speaker = document.createElement('p');
      speaker.textContent = name;
      section.prepend(speaker);
    }, names[1]);
    const editor = page.locator('textarea');
    await editor.fill('원문');
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    const hair = page.locator('[data-zone=hair]');
    await expect(hair).toHaveCount(2);
    const strokes = names.map(name => '*' + name + '의 머리를 부드럽게 쓰다듬는다.*');
    for (const index of [0, 0, 1]) {
      const box = await hair.nth(index).boundingBox();
      await touch(page, {x: box.x + box.width / 2, y: box.y + box.height / 2}, 'hair');
      const lines = index === 0 ? ['원문', strokes[0]] : ['원문', ...strokes];
      await expect(editor).toHaveValue(lines.join('\n'), {timeout: 2000});
      await expect(page.locator('main canvas:not([data-zeta-gaze])')).toHaveCount(0);
    }
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('reply brightness expires when dialogue wrappers switch around a shared editor', async () => {
  const context = await open('', extension, 2);
  try {
    const page = context.pages()[0];
    await shadowStage(page);
    await page.locator('main').evaluate(main => {
      const form = main.querySelector('form');
      form.style.cssText = 'position:absolute;bottom:60px;z-index:3';
      main.append(form);
      const first = document.createElement('div');
      first.append(main.querySelector('section'));
      const second = first.cloneNode(true);
      second.hidden = true;
      main.append(first, second);
    });
    const editor = page.locator('textarea');
    await editor.fill('원문');
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const stacks = page.locator('main img').locator('..');
    const tap = async index => {
      const box = await page.locator('[data-zone=hair]').nth(index).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(stacks.nth(index)).toHaveCSS('filter', 'brightness(1)');
      await expect(page.locator('main canvas')).toHaveCount(0);
    };
    await tap(0);
    await page.locator('section').evaluateAll(([first, second]) => {
      first.parentElement.hidden = true;
      second.parentElement.hidden = false;
    });
    await expect(stacks.first()).toHaveCSS('filter', 'brightness(0.6)', {timeout: 2000});
    await tap(1);
    await expect(stacks.first()).toHaveCSS('filter', 'brightness(0.6)');
    await expect(editor).toHaveValue('원문');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

for (const change of ['external editor', 'compound filter', 'filter state attribute']) test('reply brightness releases on ' + change, async () => {
  const context = await open('', extension, 2);
  try {
    const page = context.pages()[0];
    await shadowStage(page);
    const form = page.locator('form');
    if (change === 'external editor') await form.evaluate(node => {
      node.style.cssText = 'position:absolute;bottom:60px;z-index:3';
      document.querySelector('main').append(node);
    });
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const stack = page.locator('img[alt="인물"]').locator('..');
    if (change === 'filter state attribute') await stack.evaluate(node => {
      const style = document.createElement('style');
      style.textContent = '[data-effect="dim"] { filter: brightness(0.6); }' +
        '[data-effect="flashback"] { filter: brightness(0.6) grayscale(1); }';
      document.head.append(style);
      node.style.removeProperty('filter');
      node.dataset.effect = 'dim';
    });
    const hair = await page.locator('[data-zone=hair]').first().boundingBox();
    const select = async () => {
      await page.mouse.click(hair.x + hair.width / 2, hair.y + hair.height / 2);
      await expect(stack).toHaveCSS('filter', 'brightness(1)');
    };
    await select();
    // Wait for the tap animation to stop mutating the sprite before changing the reply.
    await expect(page.locator('main canvas')).toHaveCount(0);
    if (change === 'external editor') {
      await form.evaluate(node => { node.hidden = true; });
      await expect(stack).toHaveCSS('filter', 'brightness(0.6)', {timeout: 2000});
      await form.evaluate(node => { node.hidden = false; });
      await select();
      await expect(page.locator('main canvas')).toHaveCount(0);
      await page.locator('textarea').evaluate(node => node.replaceWith(node.cloneNode(true)));
      await expect(stack).toHaveCSS('filter', 'brightness(0.6)');
    } else if (change === 'compound filter') {
      await stack.evaluate(node => { node.style.transform = 'translateX(1px)'; });
      await expect(stack).toHaveCSS('filter', 'brightness(1)');
      await stack.evaluate(node => { node.style.filter = 'brightness(0.6) grayscale(1)'; });
      await expect(stack).toHaveCSS('filter', 'brightness(0.6) grayscale(1)', {timeout: 2000});
      await stack.evaluate(node => { node.style.filter = 'brightness(0.6)'; });
      await expect(stack).toHaveCSS('filter', 'brightness(0.6)');
      await select();
    } else {
      await stack.evaluate(node => { node.dataset.effect = 'flashback'; });
      await expect(stack).toHaveCSS('filter', 'brightness(0.6) grayscale(1)', {timeout: 2000});
      await stack.evaluate(node => { node.dataset.effect = 'dim'; });
      await expect(stack).toHaveCSS('filter', 'brightness(0.6)');
      await select();
    }
    await expect(page.locator('textarea')).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('reply brightness follows the active editor while the old editor stays visible', async () => {
  const context = await open('', extension, 2);
  try {
    const page = context.pages()[0];
    await shadowStage(page);
    await page.locator('main').evaluate(main => {
      const form = main.querySelector('form');
      form.style.cssText = 'position:absolute;bottom:60px;z-index:3';
      main.append(form);
      const replacement = form.cloneNode(true);
      replacement.style.right = '0';
      replacement.hidden = true;
      main.append(replacement);
    });
    const original = page.locator('textarea').first();
    const replacement = page.locator('textarea').last();
    await original.fill('기존 초안');
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const stack = page.locator('img[alt="인물"]').locator('..');
    const box = await page.locator('[data-zone=hair]').first().boundingBox();
    const select = async () => {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(stack).toHaveCSS('filter', 'brightness(1)');
      await expect(page.locator('main canvas')).toHaveCount(0);
    };
    await select();
    await page.locator('form').evaluateAll(([oldForm, newForm]) => {
      oldForm.querySelector('textarea').placeholder = '메모';
      newForm.hidden = false;
    });
    await expect(original).toBeVisible();
    await expect(stack).toHaveCSS('filter', 'brightness(0.6)', {timeout: 2000});
    await select();
    const other = page.locator('img[alt="둘째"]').locator('..');
    const otherHair = await page.locator('[data-zone=hair]').last().boundingBox();
    await page.mouse.move(otherHair.x + otherHair.width / 2, otherHair.y + otherHair.height / 2);
    await page.mouse.down();
    await expect(other).toHaveCSS('filter', 'brightness(1)');
    await original.evaluate(editor => { editor.placeholder = '행동이나 대사를 입력하세요'; });
    await expect(other).toHaveCSS('filter', 'brightness(0.6)', {timeout: 2000});
    await expect(page.locator('[data-zeta-official-touch] output[role=status]')).toContainText('입력창을 하나만');
    await page.mouse.up();
    await expect(stack).toHaveCSS('filter', 'brightness(0.6)', {timeout: 2000});
    await expect(original).toHaveValue('기존 초안');
    await expect(replacement).toHaveValue('');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('reply brightness follows clicks and drags, restoring the last selection on cancellation', async () => {
  const context = await open('', extension, 2);
  try {
    const page = context.pages()[0];
    await shadowStage(page);
    const toggleButton = page.getByRole('button', toggle);
    await toggleButton.click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const first = page.locator('img[alt="인물"]').locator('..');
    const second = page.locator('img[alt="둘째"]').locator('../..');
    await page.locator('img[alt="둘째"]').evaluate(img => {
      const inner = document.createElement('div');
      img.before(inner);
      inner.append(img);
    });
    const dim = 'brightness(0.6)', bright = 'brightness(1)';
    const cheek = await page.locator('[data-zone=right]').first().boundingBox();
    const hair = await page.locator('[data-zone=hair]').last().boundingBox();
    const center = box => [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(...center(cheek));
    await expect(first).toHaveCSS('filter', dim);
    await page.mouse.click(...center(cheek));
    await expect(first).toHaveCSS('filter', bright);
    await expect(second).toHaveCSS('filter', dim);
    await page.mouse.click(...center(hair));
    await expect(second).toHaveCSS('filter', bright);
    await expect(first).toHaveCSS('filter', dim);
    const editor = page.locator('textarea');
    await expect(editor).toHaveValue(action);
    const drag = async (box, selected, other) => {
      const [x, y] = center(box);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await expect(selected).toHaveCSS('filter', bright);
      await expect(other).toHaveCSS('filter', dim);
      await page.mouse.move(x + (box === cheek ? 4 : 8), y, {steps: 4});
      await expect(selected).toHaveCSS('filter', bright);
      await expect(other).toHaveCSS('filter', dim);
    };
    await drag(cheek, first, second);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(first).toHaveCSS('filter', dim);
    await expect(second).toHaveCSS('filter', bright);
    await expect(editor).toHaveValue(action);
    await drag(cheek, first, second);
    await page.mouse.up();
    await expect(editor).toHaveValue(action + '\n' + pullAction);
    await expect(first).toHaveCSS('filter', bright);
    await drag(hair, second, first);
    await page.mouse.up();
    await expect(editor).toHaveValue([action, pullAction, secondHair].join('\n'));
    await expect(second).toHaveCSS('filter', bright);
    await expect(first).toHaveCSS('filter', dim);
    // A transient line also retires the retained highlight after a successful drag.
    await page.locator('section').evaluate(section => {
      const line = document.createElement('p');
      line.textContent = '다른 장면';
      section.append(line);
      line.remove();
    });
    await expect(second).toHaveCSS('filter', dim);
    await page.mouse.click(...center(hair));
    await expect(second).toHaveCSS('filter', bright);
    await page.locator('form').evaluate(form => form.remove());
    await expect(second).toHaveCSS('filter', dim);
    await page.mouse.click(...center(cheek));
    await expect(first).toHaveCSS('filter', dim);
  } finally { await context.close(); }
});

for (const part of ['hair', 'right']) test('T47: visual touch before replying on ' + part, async () => {
  const context = await open('', extension, 2);
  try {
    const page = context.pages()[0];
    await shadowStage(page);
    const body = page.locator('body'), editor = page.locator('textarea');
    const image = page.locator('img[alt="인물"]');
    const patch = page.locator('main canvas[aria-hidden=true]:not([data-zeta-gaze])');
    await page.locator('form').evaluate(form => {
      const line = document.createElement('p');
      line.textContent = '첫 장면';
      form.before(line);
      window.replyForm = form;
      form.remove();
      document.addEventListener('input', () => document.body.dataset.edited = 'yes');
    });
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const box = await page.locator('[data-zone=' + part + ']').first().boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const drag = async () => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + (part === 'hair' ? 8 : 4), y, {steps: 4});
      await expect(patch).toBeVisible({timeout: 2000});
      await expect(image).toHaveCSS('mask-image', /gradient/);
    };
    await drag();
    await page.mouse.up();
    await expect(patch).toHaveCount(0);
    await expect(image).toHaveCSS('mask-image', 'none');
    await expect(page.locator('[data-zeta-official-touch] output[role=status]')).toBeEmpty();

    await drag();
    await page.locator('section p').evaluate(line => { line.textContent = '다른 장면'; });
    await expect(patch).toHaveCount(0);
    await page.mouse.up();
    await expect(body).toHaveAttribute('data-progress', '0');

    await drag();
    await page.locator('section').evaluate(scene => scene.append(window.replyForm));
    await page.mouse.up();
    await expect(patch).toHaveCount(0);
    await expect(editor).toHaveValue('');
    await expect(body).not.toHaveAttribute('data-edited', 'yes');
    await expect(editor).not.toBeFocused();
    await drag();
    await page.mouse.up();
    await expect(editor).toHaveValue(part === 'hair' ? hairAction : pullAction);
    await expect(body).toHaveAttribute('data-progress', '0');
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
    await page.mouse.click(480, 320);
    await expect(body).toHaveAttribute('data-progress', '1');
  } finally { await context.close(); }
});

test('official VN shadow: transparent stage, empty reply, two overlapping sprites and saved calibration', async () => {
  const context = await open('', extension, 2);
  try {
    const page = context.pages()[0];
    await shadowStage(page);
    const editor = page.locator('textarea'), toggleButton = page.getByRole('button', toggle);
    const first = page.locator('img[alt="인물"]'), second = page.locator('img[alt="둘째"]');
    const gaze = page.locator('[data-zeta-gaze]');
    await toggleButton.click({modifiers: ['Shift']});
    // Re-enter with a cached single portrait, then add the overlapping
    // second portrait. A face-only cache hit must not skip the outline.
    await second.evaluate(img => { window.extra = img; img.remove(); });
    await expect(page.locator('[data-zone]')).toHaveCount(3);
    await toggleButton.click();
    await toggleButton.click();
    await toggleButton.click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(3);
    await page.evaluate(() => document.querySelector('#stage-input').previousElementSibling.append(window.extra));
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    await page.locator('[data-zone=right]').first().hover({force: true});
    await expect(first).toHaveCSS('mask-image', /gradient/);
    await calibrationButton(page, '위치 보정').click();
    await calibrationButton(page, '1. 인물').click();
    await calibrationButton(page, '적용').click();
    await expect(calibrationDialog(page)).toHaveCount(0);
    await toggleButton.click();
    await toggleButton.click();
    await toggleButton.click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const point = async (part, actor) => {
      const rect = await page.locator('[data-zone=' + part + ']').nth(actor).boundingBox();
      return {x:rect.x + rect.width / 2, y:rect.y + rect.height / 2};
    };
    const cheek = await point('right', 0), other = await point('left', 1);
    expect(cheek.x).toBeGreaterThan((await second.boundingBox()).x);
    for (const [where, sprite] of [[cheek, first], [other, second]]) {
      await page.mouse.move(where.x, where.y);
      await expect(page.locator('[data-hand]')).toHaveCount(1);
      await expect(gaze).toHaveCount(1);
      await expect(sprite).toHaveCSS('mask-image', /gradient/);
    }
    await page.mouse.move(40, 230);
    await expect(gaze).toHaveCount(0);
    await expect(editor).toHaveValue('');
    await touch(page, cheek, 'right');
    await expect(editor).toHaveValue(action);
    await page.mouse.move(other.x, other.y);
    await page.mouse.down();
    await page.mouse.move(other.x + 4, other.y, {steps: 4});
    await page.waitForTimeout(180);
    await page.mouse.up();
    await expect(editor).toHaveValue(action + '\n' + secondPull);
    const head = await point('hair', 0);
    await touch(page, head, 'hair');
    await expect(editor).toHaveValue(action + '\n' + secondPull + '\n' + hairAction);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
    await page.mouse.move(cheek.x, cheek.y);
    await expect(gaze).toHaveCount(1);
    await expect(page.locator('[data-hand]')).toHaveCount(1);
    // Let the gaze settle, then turn the stage into a control without moving.
    await page.waitForTimeout(450);
    await page.locator('#stage-input').evaluate(el => el.setAttribute('role', 'button'));
    await expect(page.locator('[data-hand]')).toHaveCount(0);
    await expect(gaze).toHaveCount(0);
    await expect(first).toHaveCSS('mask-image', 'none');
    await page.mouse.click(cheek.x, cheek.y);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '1');
    await expect(editor).toHaveValue(action + '\n' + secondPull + '\n' + hairAction);
  } finally { await context.close(); }
});

test('official VN shadow: pending outline must not block saved actors or overwrite edits', async () => {
  const context = await open('');
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await legacyCalibrations(context);
    let calls = 0;
    await context.route('**/assets/actor.webp', async route => {
      if (route.request().resourceType() === 'fetch') {
        calls++;
        await gate;
      }
      return route.fallback();
    });
    const page = context.pages()[0];
    await shadowStage(page);
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect.poll(() => calls).toBe(1);
    const markers = page.locator('[data-zone=left]');
    await expect(markers).toHaveCount(2, {timeout: 2000});
    const left = markers.first();
    const top = (await left.boundingBox()).y;
    await markers.last().click({force: true});
    await expect(page.locator('textarea')).toHaveValue(secondTap);
    await calibrationButton(page, '위치 보정').click();
    await calibrationButton(page, '1. 인물').click();
    await adjustCheek(page);
    await calibrationButton(page, '적용').click();
    await expect(left).toBeVisible();
    const moved = (await left.boundingBox()).y;
    expect(moved).toBeGreaterThan(top);
    const gaze = page.locator('[data-zeta-gaze]');
    await left.hover({force: true});
    await expect(gaze).toHaveCount(0);
    release();
    await expect(gaze).toHaveCount(1);
    expect((await left.boundingBox()).y).toBe(moved);
    expect(calls).toBe(1);
    await expect(page.locator('textarea')).toHaveValue(secondTap);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally {
    release();
    await context.close();
  }
});

test('official VN shadow: invalid inner canvas at release cancels draft and restores mask', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const image = page.locator('main img');
    await officialShadow(image, 4);
    const editor = page.locator('textarea');
    await editor.fill('원문');
    const {x, y} = await cheekCenter(page, 'left');
    for (const child of ['last', 'first', 'intact']) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 8, y);
      const layer = page.locator('main img + div');
      await expect(layer.locator('canvas')).toHaveCount(2);
      await page.mouse.move(x, y);
      await layer.evaluate((el, child) => {
        window.addEventListener('pointerup', () => {
          if (child === 'last') el.lastElementChild.style.width = '1px';
          if (child === 'first') el.firstElementChild.width = 0;
          document.body.dataset.loss = child;
        }, {capture: true, once: true});
      }, child);
      await page.mouse.up();
      await expect(layer).toHaveCount(0);
      await expect(image).toHaveCSS('mask-image', 'none');
      await expect(page.locator('body')).toHaveAttribute('data-loss', child);
      await expect(editor).toHaveValue(child === 'intact' ? '원문\n' + pullAction : '원문', {timeout: 1000});
    }
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T06/T50: a cleared line during a cheek drag preserves native click behaviour', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const button = page.getByRole('button', toggle), body = page.locator('body');
    const editor = page.locator('textarea'), image = page.locator('main img');
    const start = await cheekCenter(page, 'left'), box = await image.boundingBox();
    const torso = {x: box.x + box.width / 2, y: box.y + box.height * .35};
    await editor.fill('원문');
    for (const enabled of [false, true]) {
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', String(enabled));
      if (enabled) await expect(button).toHaveAttribute('aria-description', '머리와 양쪽 볼 인식 완료');
      for (const draggable of [true, false]) {
        await image.evaluate((img, value) => {
          document.body.dataset.progress = '0';
          img.draggable = value;
        }, draggable);
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(torso.x, torso.y, {steps: 5});
        if (enabled) await expect(page.locator('main canvas')).toHaveCount(1);
        await page.locator('#line').evaluate(line => {
          const next = document.createElement('p');
          next.textContent = '다른 장면';
          line.after(next);
          next.replaceChildren();
          next.remove();
        });
        await expect(page.locator('main canvas')).toHaveCount(0);
        await page.mouse.up();
        await expect(editor).toHaveValue('원문');
        await expect(body).toHaveAttribute('data-progress', draggable ? '0' : '1');
        await page.mouse.click(torso.x, torso.y);
        await expect(body).toHaveAttribute('data-progress', draggable ? '1' : '2');
      }
    }
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T07/T28: release hair strokes and outward cheek pulls on the empty VN stage', async () => {
  const context = await open('', extension, 2);
  try {
    const page = context.pages()[0];
    await shadowStage(page);
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const editor = page.locator('textarea');
    const drag = async (part, index, dx, dy, cancel = false) => {
      await editor.fill('원문');
      const box = await page.locator('[data-zone=' + part + ']').nth(index).boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, {steps: 8});
      await expect(editor).toHaveValue('원문');
      if (cancel) await page.keyboard.press('Escape');
      await page.mouse.up();
    };
    for (const args of [['right', 0, 52, 17], ['left', 1, -48, 5], ['right', 1, 98, 14]]) {
      await drag(...args);
      await expect(editor).toHaveValue('원문\n' + (args[1] === 0 ? pullAction : secondPull), {timeout: 1500});
    }
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    for (const [index, dx, dy] of [[1, 98, 14], [0, -98, 0], [0, 0, -35]]) {
      await drag('hair', index, dx, dy);
      await expect(editor).toHaveValue('원문\n' + (index === 0 ? hairAction : secondHair), {timeout: 1500});
      await expect(page.locator('main img').nth(index).locator('..')).toHaveCSS('filter', 'brightness(1)');
      await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    }
    // Leaving the viewport still cancels, even after crossing empty stage pixels.
    const hair = await page.locator('[data-zone=hair]').first().boundingBox();
    await drag('hair', 0, 0, -hair.y - hair.height);
    await expect(editor).toHaveValue('원문');
    // Esc keeps the native stage click for both gestures.
    await drag('right', 1, 98, 14, true);
    await expect(editor).toHaveValue('원문');
    await drag('hair', 1, 98, 14, true);
    await expect(editor).toHaveValue('원문');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '2');
    await drag('left', 1, 98, 14);
    await expect(editor).toHaveValue('원문');
    const box = await page.locator('[data-zone=right]').last().boundingBox();
    await page.evaluate(({x, y}) => {
      const button = document.createElement('button');
      button.style.cssText = 'position:fixed;z-index:3;width:40px;height:40px;left:' +
        (x + 85) + 'px;top:' + y + 'px';
      document.body.append(button);
    }, box);
    await drag('right', 1, 98, 14);
    await expect(editor).toHaveValue('원문');
    await expect(page.locator('body')).toHaveAttribute('data-progress', '2');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T50: drag to the torso, release hair on a transparent margin and reject controls', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea'), body = page.locator('body');
    const image = page.locator('main img');
    const rect = await image.boundingBox();
    const torso = {x: rect.x + rect.width / 2, y: rect.y + rect.height * .35};
    const margin = {x: torso.x - rect.height * .25, y: rect.y + rect.height * .08};
    const drag = async (part, end) => {
      const start = await cheekCenter(page, part);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, {steps: 5});
      await expect(editor).toHaveValue('원문');
      await page.mouse.up();
    };
    await page.mouse.move(torso.x, torso.y);
    await expect(page.locator('[data-hand]')).toHaveCount(0);
    for (const part of ['hair', 'left', 'right']) {
      await editor.fill('원문');
      await drag(part, torso);
      await expect(editor).toHaveValue('원문\n' + (part === 'hair' ? hairAction : pullAction), {timeout: 2000});
      await expect(body).toHaveAttribute('data-progress', '0');
    }
    await editor.fill('원문');
    await drag('hair', margin);
    await expect(editor).toHaveValue('원문\n' + hairAction);
    await editor.fill('원문');
    await drag('right', margin);
    await drag('left', await cheekCenter(page, 'right'));
    await page.evaluate(({x, y}) => {
      const button = document.createElement('button');
      button.style.cssText = 'position:fixed;width:40px;height:40px;left:' + (x-20) + 'px;top:' + (y-20) + 'px';
      document.body.append(button);
    }, torso);
    await drag('left', torso);
    await drag('hair', torso);
    await expect(editor).toHaveValue('원문');
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T50: distinguish a visible shoulder from overlapping pixels on the same VN stage', async () => {
  const context = await open('');
  try {
    const page = context.pages()[0];
    await shadowStage(page);
    // Offset the foreground sprite by 44px. Its sloping shoulder crosses
    // the back portrait's centre line between these two release points.
    await page.locator('img[alt="둘째"]').evaluate(img => { img.parentElement.style.left = '-4px'; });
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const editor = page.locator('textarea');
    const rect = await page.locator('img[alt="인물"]').boundingBox();
    const cheek = await page.locator('[data-zone=left]').first().boundingBox();
    for (const [height, expected] of [[.215, ''], [.195, pullAction]]) {
      await page.mouse.move(cheek.x + cheek.width / 2, cheek.y + cheek.height / 2);
      await expect(page.locator('[data-hand]')).toHaveCount(1);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height * height, {steps: 5});
      await page.mouse.up();
      await expect(editor).toHaveValue(expected, {timeout: 2000});
    }
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T50: a saved VN portrait owns only its own body with and without a reply', async () => {
  const context = await open('');
  try {
    await legacyCalibrations(context);
    const page = context.pages()[0];
    await shadowStage(page);
    const editor = page.locator('textarea'), body = page.locator('body');
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const image = page.locator('img[alt="인물"]');
    const rect = await image.boundingBox();
    const torso = {x: rect.x + rect.width / 2, y: rect.y + rect.height * .35};
    const second = await page.locator('img[alt="둘째"]').boundingBox();
    const drag = async (part, x, cancel = false) => {
      const start = await page.locator('[data-zone=' + part + ']').first().boundingBox();
      await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
      await page.mouse.down();
      await page.mouse.move(x, torso.y, {steps: 6});
      if (cancel) await page.keyboard.press('Escape');
      await page.mouse.up();
    };
    await page.locator('[data-zone=right]').first().hover({force: true});
    await expect(image).toHaveCSS('mask-image', /gradient/);
    await drag('right', second.x + second.width / 2);
    await expect(editor).toHaveValue('');
    await drag('hair', torso.x);
    await expect(editor).toHaveValue(hairAction, {timeout: 2000});
    await drag('left', torso.x);
    await expect(editor).toHaveValue(hairAction + '\n' + pullAction);
    await page.locator('form').evaluate(form => form.remove());
    for (const part of ['hair', 'left']) {
      await drag(part, torso.x);
      await drag(part, torso.x, true);
    }
    await expect(body).toHaveAttribute('data-progress', '0');
    await expect(body).not.toHaveAttribute('data-sent', 'yes');
    await page.mouse.click(torso.x, torso.y);
    await expect(body).toHaveAttribute('data-progress', '1');
  } finally { await context.close(); }
});

test('T51: start hair and both cheek gestures just outside the saved VN ellipses', async () => {
  const context = await open('');
  try {
    await legacyCalibrations(context);
    const page = context.pages()[0];
    await shadowStage(page);
    await page.getByRole('button', toggle).click({modifiers: ['Shift']});
    await expect(page.locator('[data-zone]')).toHaveCount(6);
    const editor = page.locator('textarea'), hand = page.locator('[data-hand]');
    const rect = await page.locator('img[alt="인물"]').boundingBox();
    const torso = {x: rect.x + rect.width / 2, y: rect.y + rect.height * .35};
    const edge = async part => {
      const box = await page.locator('[data-zone=' + part + ']').first().boundingBox();
      if (part === 'hair') return {x: box.x + box.width / 2, y: box.y + box.height + 2};
      return {x: part === 'left' ? box.x + box.width + 2 : box.x - 2, y: box.y + box.height / 2};
    };
    const gesture = async (start, end) => {
      await page.mouse.move(start.x, start.y);
      await expect(hand).toHaveAttribute('data-hand', 'open');
      await page.mouse.down();
      if (end) await page.mouse.move(end.x, end.y, {steps: 5});
      await page.mouse.up();
    };
    await editor.fill('원문');
    const hair = await edge('hair');
    await gesture(hair);
    await expect(editor).toHaveValue('원문');
    await gesture(hair, torso);
    const lines = ['원문', hairAction];
    await expect(editor).toHaveValue(lines.join('\n'));
    for (const part of ['left', 'right']) {
      const start = await edge(part);
      await gesture(start);
      lines.push(action);
      await expect(editor).toHaveValue(lines.join('\n'));
      await gesture(start, torso);
      lines.push(pullAction);
      await expect(editor).toHaveValue(lines.join('\n'));
    }
    await page.mouse.move(torso.x, torso.y);
    await expect(hand).toHaveCount(0);
    await page.locator('form').evaluate(form => form.remove());
    await gesture(hair, torso);
    await gesture(await edge('left'));
    await gesture(await edge('right'), torso);
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});

test('T50/T51: a moving portrait still accepts a drag ending just outside the translated cheek', async () => {
  const context = await open('');
  try {
    const page = await prepareCheeks(context);
    const editor = page.locator('textarea'), image = page.locator('main img');
    const cheek = page.locator('[data-zone=left]');
    const start = await cheekCenter(page, 'left');
    const box = await cheek.boundingBox();
    await editor.fill('원문');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await image.evaluate(img => { img.style.transform = 'translateX(5px)'; });
    await expect.poll(async () => (await cheek.boundingBox()).x).toBeCloseTo(box.x + 5, 1);
    const moved = await cheek.boundingBox();
    await page.mouse.move(moved.x + moved.width + 2, start.y, {steps: 5});
    await expect(editor).toHaveValue('원문');
    await page.mouse.up();
    await expect(editor).toHaveValue('원문\n' + pullAction, {timeout: 2000});
    await expect(page.locator('body')).toHaveAttribute('data-progress', '0');
    await expect(page.locator('body')).not.toHaveAttribute('data-sent', 'yes');
  } finally { await context.close(); }
});
