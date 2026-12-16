import {test, expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const origin = 'http://touch.test';

test.use({viewport: {width: 320, height: 500}});

test.beforeEach(async ({page}) => {
 const original = await readFile(path.join(root, 'assets/characters/base.webp'));
 const smallImage = await page.evaluate(async url => {
  const image = new Image(); image.src = url; await image.decode();
  const scale = Math.min(1, 384 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png').split(',')[1];
 }, 'data:image/webp;base64,' + original.toString('base64'));
 await page.route(origin + '/**', async route => {
  const relative = new URL(route.request().url()).pathname.slice(1);
  if (!relative) {
   await route.fulfill({contentType: 'text/html', body: `<!doctype html><html lang="ko"><meta charset="utf-8">
    <style>body{margin:0}#stage{position:relative;width:320px;height:500px}img{width:320px;height:440px;object-fit:contain;object-position:bottom}
    #dialogue{position:absolute;bottom:0;background:#222;color:white;padding:8px} [contenteditable]{white-space:pre-wrap;min-height:35px}</style>
    <div id="stage"><img id="actor" alt="시험 인물" src="/assets/characters/base.webp">
    <div id="dialogue"><p id="line">읽고 있던 대사는 그대로 있어요.</p>
    <div contenteditable="true" role="textbox" aria-label="행동이나 대사를 입력하세요…"></div>
    <button id="send">전송</button><button id="next">다음으로</button></div></div></html>`});
   return;
  }
  if (relative === 'assets/characters/base.webp') {
   await route.fulfill({body: Buffer.from(smallImage, 'base64'), contentType: 'image/png'});
   return;
  }
  const file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep)) return route.abort();
  const contentType = /\.m?js$/.test(file) ? 'text/javascript' : /\.html$/.test(file) ? 'text/html' : undefined;
  await route.fulfill({body: await readFile(file), contentType});
 });
 await page.goto(origin);
});

test('official rich text draft keeps existing text, deduplicates, blocks composition and never submits', async ({page}) => {
 await page.evaluate(async () => {
  const {createOfficialComposer} = await import('/src/zeta/official-vn-composer.mjs');
  window.current = true;
  window.writer = createOfficialComposer({isCurrent: () => window.current});
  window.sent = 0;
  document.querySelector('#send').onclick = () => window.sent++;
 });
 const editor = page.getByRole('textbox');
 const draft = '  내가 쓰던 말\n다음 줄도 그대로  ';
 await editor.fill(draft);
 const action = '*시험 인물의 볼을 살짝 당긴다.*';
 await page.evaluate(action => window.writer.stage(action), action);
 await expect(editor).toHaveText(action + '\n' + draft, {useInnerText: true});
 await page.evaluate(action => window.writer.stage(action), action);
 expect(await editor.innerText()).toBe(action + '\n' + draft);
 expect(await page.evaluate(() => window.sent)).toBe(0);
 await editor.dispatchEvent('compositionstart');
 expect(await page.evaluate(async () => {
  try {await window.writer.stage('*코끝 톡*');} catch (error) {return error.code;}
 })).toBe('composing');
 await editor.dispatchEvent('compositionend');
 await page.evaluate(() => {window.current = false;});
 expect(await page.evaluate(async () => {
  try {await window.writer.stage('*코끝 톡*');} catch (error) {return error.code;}
 })).toBe('room_changed');
 expect(await editor.innerText()).toBe(action + '\n' + draft);
});

test('native textarea updates controlled input state, respects its limit and detects rejected edits', async ({page}) => {
 const result = await page.evaluate(async () => {
  const {createOfficialComposer} = await import('/src/zeta/official-vn-composer.mjs');
  const original = document.querySelector('[contenteditable]');
  const input = document.createElement('textarea');
  input.setAttribute('placeholder', '행동이나 대사를 입력하세요…');
  input.maxLength = 1000;
  original.replaceWith(input);
  input.value = '  기존 대사\n그대로  ';
  let committed = input.value;
  input.addEventListener('input', () => {committed = input.value;});
  const writer = createOfficialComposer({isCurrent: () => true});
  await writer.stage('*볼을 당긴다.*');
  const staged = input.value;
  const controlled = committed === staged;
  input.value = '가'.repeat(1000);
  let tooLong;
  try {await writer.stage('*볼을 당긴다.*');} catch (error) {tooLong = error.code;}
  const preserved = input.value.length === 1000;
  input.value = '원래 초안';
  input.addEventListener('input', () => {queueMicrotask(() => {input.value = '원래 초안';});});
  let rejected;
  try {await writer.stage('*코끝 톡*');} catch (error) {rejected = error.code;}
  const second = input.cloneNode();
  input.after(second);
  let ambiguous;
  try {await writer.stage('*코끝 톡*');} catch (error) {ambiguous = error.code;}
  return {staged, controlled, tooLong, preserved, rejected, ambiguous};
 });
 expect(result).toEqual({staged: '*볼을 당긴다.*\n  기존 대사\n그대로  ', controlled: true,
  tooLong: 'too_long', preserved: true, rejected: 'write_rejected', ambiguous: 'no_composer'});
});

test('original sprite overlay exposes nine modes, preserves reading and stages a completed cheek without sending', async ({page}) => {
 test.setTimeout(180_000);
 await page.evaluate(async () => {
  const {FaceAuto} = await import('/src/character/face-auto.mjs');
  const {mountOfficialCheek} = await import('/src/zeta/official-vn-touch.mjs');
  const image = document.querySelector('#actor');
  await image.decode();
  // Official VN layers can cover the sprite with transparent scene elements.
  // Those layers must not make the visible face's touch targets unavailable.
  const visualLayer = document.createElement('div');
  visualLayer.style.cssText = 'position:absolute;inset:0 0 60px;';
  image.after(visualLayer);
  const face = await new FaceAuto().detect(image);
  window.sent = window.advanced = 0;
  document.querySelector('#send').onclick = () => window.sent++;
  document.querySelector('#next').onclick = () => window.advanced++;
  window.mounted = await mountOfficialCheek({image, url: image.src, name: image.alt}, face, () => true);
 });
 const host = page.locator('[data-zeta-vn-touch]');
 const gesture = host.locator('#gesture-demo');
 const cheek = host.getByRole('button', {name: '왼쪽 볼 살짝 당기기'});
 await expect(cheek).toBeEnabled();
 const bounds = await cheek.boundingBox();
 await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
 await page.mouse.down();
 await page.mouse.move(bounds.x + bounds.width / 2 - 26, bounds.y + bounds.height / 2, {steps: 5});
 await page.mouse.up();
 await expect(host.getByRole('button', {name: '행동 초안 확인'})).toBeVisible();
 await expect(page.getByRole('textbox')).toBeEmpty();
 // Re-grip the returning pose without replacing the controller or zeroing its spring.
 await page.waitForTimeout(65);
 await cheek.evaluate(button => {
  const gesture = button.getRootNode().querySelector('#gesture-demo');
  button.addEventListener('pointerdown', () => {
   const before = Number(gesture.dataset.pullX);
   requestAnimationFrame(() => {window.regrip = {before, after: Number(gesture.dataset.pullX)};});
  }, {capture: true, once: true});
 });
 await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
 await page.mouse.down();
 await expect.poll(() => page.evaluate(() => window.regrip)).toBeTruthy();
 const {before, after} = await page.evaluate(() => window.regrip);
 expect(Math.abs(after)).toBeGreaterThan(0);
 expect(Math.abs(after - before)).toBeLessThan(.0002);
 await page.mouse.move(bounds.x + bounds.width / 2 - 22, bounds.y + bounds.height / 2, {steps: 4});
 await page.mouse.up();
 await host.getByRole('button', {name: '행동 초안 확인'}).click();
 const select = host.getByLabel('터치 동작 선택');
 expect(await select.locator('option').count()).toBe(9);
 await host.getByRole('button', {name: '답장에 담기'}).click();
 await expect(page.getByRole('textbox')).toContainText('시험 인물의 볼');
 expect(await page.evaluate(() => ({sent: window.sent, advanced: window.advanced}))).toEqual({sent: 0, advanced: 0});
 await expect(page.locator('#line')).toHaveText('읽고 있던 대사는 그대로 있어요.');
 for (const mode of ['lean', 'tickle', 'flick', 'kiss', 'boop', 'chin', 'gaze', 'pet']) {
  if (await host.locator('.touch-card').isHidden()) await host.getByRole('button', {name: '터치 동작', exact: true}).click();
  await select.selectOption(mode);
  if (mode === 'gaze') {
   const draftBefore = await page.getByRole('textbox').innerText();
   const candidateBefore = await host.locator('[data-preview]').textContent();
   await page.mouse.move(2, 180);
   await expect.poll(async () => Number(await gesture.getAttribute('data-gaze-x'))).toBeLessThan(-.8);
   await page.mouse.move(318, 180);
   await expect.poll(async () => Number(await gesture.getAttribute('data-gaze-x'))).toBeGreaterThan(.8);
   await page.mouse.move(160, 2);
   await expect.poll(async () => Number(await gesture.getAttribute('data-gaze-y'))).toBeLessThan(-.8);
   await page.mouse.move(160, 230);
   await expect.poll(async () => Number(await gesture.getAttribute('data-gaze-y'))).toBeGreaterThan(.8);
   expect(await page.getByRole('textbox').innerText()).toBe(draftBefore);
   expect(await host.locator('[data-preview]').textContent()).toBe(candidateBefore);
   await page.mouse.move(-1, -1);
   await expect.poll(async () => Math.abs(Number(await gesture.getAttribute('data-gaze-x')))).toBeLessThan(.01);
  }
  const target = host.locator('[data-native-touch-target]').first();
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (mode === 'lean') await page.waitForTimeout(1700);
  else if (mode === 'tickle' || mode === 'pet') {
   for (let step = 0; step < 8; step++) {
    await page.mouse.move(x + (step % 2 ? -7 : 7), y, {steps: 2});
    await page.waitForTimeout(75);
   }
  } else if (mode === 'flick') await page.mouse.move(x, y + 20, {steps: 4});
  else if (mode === 'chin') await page.mouse.move(x, y - 55, {steps: 4});
  else if (mode === 'gaze') await page.mouse.move(x + 30, y - 15, {steps: 4});
  await page.mouse.up();
  await host.getByRole('button', {name: '행동 초안 확인'}).click();
  const preview = host.locator('[data-preview]');
  const actions = {lean: '받쳐 준다', tickle: '간질인다', flick: '딱밤', kiss: '입을 맞춘다',
   boop: '톡 건드린다', chin: '눈을 맞춘다', gaze: '시선을 끈다', pet: '쓰다듬는다'};
  await expect(preview).toContainText(actions[mode]);
  await expect(preview).toContainText('시험 인물의');
 }
 expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
 await page.screenshot({path: '/tmp/zeta-touch-reply-320.png'});
});
