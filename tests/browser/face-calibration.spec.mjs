import {chromium, expect, test} from '@playwright/test';
import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {zonesForFace} from '../../src/character/official-zones.mjs';

// Use a test-only extension with the build's ID, host match and storage permission.
// No gesture handlers, reply editor adapter or detector run in this fixture.
async function fixture(info, detected = null) {
  const folder = info.outputPath('calibration');
  await mkdir(folder, {recursive: true});
  const {manifest_version, name, version, key, permissions, content_scripts} =
    JSON.parse(await readFile('dist/extension/manifest.json', 'utf8'));
  const js = ['official-calibration-geometry.js', 'official-calibration.js',
    'official-calibration-store.js', 'official-calibration-view.js'];
  for (const file of js) await copyFile(path.join('src/zeta', file), path.join(folder, file));
  await writeFile(path.join(folder, 'manifest.json'), JSON.stringify({
    manifest_version, name, version, key, permissions,
    content_scripts: [{...content_scripts[0], js: [...js, 'fixture.js']}]
  }));
  await writeFile(path.join(folder, 'fixture.js'), `
    const local = chrome.storage.local;
    let rejectSave = location.pathname.endsWith('/failure');
    const store = ZetaOfficialCalibrationStore.createCalibrationStore({
      get: key => local.get(key),
      async set(record) {
        document.body.dataset.attempts = String(Number(document.body.dataset.attempts || 0) + 1);
        if (rejectSave) {
          rejectSave = false;
          throw Error('quota');
        }
        await local.set(record);
      }
    });
    const image = document.querySelector('img');
    const opener = document.querySelector('button');
    opener.onclick = async () => {
      await image.decode();
      const url = image.currentSrc;
      const controller = new AbortController();
      const {signal} = controller;
      const size = {width: image.naturalWidth, height: image.naturalHeight};
      const valid = () => !signal.aborted && image.currentSrc === url;
      const face = await store.read(url, size) ?? ${JSON.stringify(detected)};
      if (!valid()) return;
      const session = ZetaOfficialCalibration.createCalibration({
        size, face, valid,
        save: value => store.write(url, value)
      });
      const observer = new MutationObserver(() => controller.abort());
      observer.observe(image, {attributes: true, attributeFilter: ['src']});
      ZetaOfficialCalibrationView.openCalibration({
        image, opener, signal, session,
        onClose(result) {
          observer.disconnect();
          document.body.dataset.result = result ? 'applied' : 'cancelled';
        }
      });
    };
    opener.disabled = false;
  `);
  return async () => {
    const context = await chromium.launchPersistentContext(info.outputPath('profile'), {
      channel: 'chromium', headless: true, viewport: {width: 640, height: 800},
      args: ['--disable-extensions-except=' + folder, '--load-extension=' + folder]
    });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://assets-labs.zeta-ai.io') {
        return route.fulfill({path: path.resolve('assets/characters/base.webp'), contentType: 'image/webp'});
      }
      if (url.origin !== 'https://labs.zeta-ai.io') return route.abort();
      const asset = url.pathname.endsWith('/b') ? 'b' : 'a';
      return route.fulfill({contentType: 'text/html', body: `
        <!doctype html><meta charset="utf-8"><button disabled>위치 보정</button>
        <textarea>원문</textarea>
        <img width="240" src="https://assets-labs.zeta-ai.io/assets/${asset}.webp">`});
    });
    return context;
  };
}

const room = 'https://labs.zeta-ai.io/ko/vn/rooms/';
const button = (page, name) => page.getByRole('button', {name, exact: true});
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, {steps: 4});
  await page.mouse.up();
}

test('T18/33–36/43: isolated calibration editor, storage and restart', async ({}, info) => {
  const launch = await fixture(info);
  let context = await launch();
  try {
    let page = context.pages()[0];
    await page.goto(room + 'a');
    await button(page, '위치 보정').click();
    const board = page.locator('canvas');
    await board.click();
    await expect(page.getByRole('status')).toContainText('가로와 세로');
    const rect = await board.boundingBox();
    const point = (x, y) => ({x: rect.x + x * rect.width, y: rect.y + y * rect.height});
    await drag(page, point(.408, .049), point(.593, .183));
    const line = page.getByRole('slider', {name: '얼굴 보호선'});
    const boundary = () => line.evaluate(el => Number(el.getAttribute('aria-valuenow')));
    const initialTop = await boundary();
    const grip = await line.locator('span').boundingBox();
    await page.mouse.move(grip.x + 10, grip.y + 10);
    await page.mouse.down();
    await page.mouse.move(grip.x + 10, grip.y - 30);
    await expect(button(page, '적용')).toBeDisabled();
    expect(await boundary()).toBeLessThan(initialTop);
    await board.evaluate(canvas => {
      const section = canvas.parentElement;
      section.addEventListener('pointermove', e => section.releasePointerCapture(e.pointerId), {once: true});
    });
    await page.mouse.move(grip.x + 10, grip.y - 28);
    await page.mouse.move(grip.x + 10, grip.y - 26);
    await page.mouse.up();
    expect(await boundary()).toBe(initialTop);
    await line.press('ArrowDown');
    expect(await boundary()).toBeCloseTo(initialTop + 1);
    const left = button(page, '왼쪽 볼'), right = button(page, '오른쪽 볼');
    const position = locator => locator.evaluate(el => [el.style.left, el.style.top].join());
    const original = await position(left);
    const other = await position(right);
    await left.press('ArrowRight');
    expect(await position(left)).not.toBe(original);
    expect(await position(right)).toBe(other);
    await page.screenshot({path: info.outputPath('preview.png')});
    const centre = async locator => {
      const {x, y, width, height} = await locator.boundingBox();
      return {x: x + width / 2, y: y + height / 2};
    };
    const start = await centre(left);
    await drag(page, start, await centre(right));
    await expect(button(page, '적용')).toBeDisabled();
    await expect(page.getByRole('status')).toContainText('겹친');
    await drag(page, await centre(left), {...start, y: start.y + 12});
    await expect(button(page, '적용')).toBeEnabled();
    const moved = await centre(left);
    expect(Math.abs(moved.y - start.y - 12)).toBeLessThan(1);
    await button(page, '전체 보기').click();
    const applied = await position(left);
    const offset = async () => {
      const image = await board.boundingBox();
      const cheek = await centre(left);
      return [cheek.x - image.x, cheek.y - image.y];
    };
    const [x, y] = await offset();
    await page.setViewportSize({width: 640, height: 400});
    const [halfX, halfY] = await offset();
    expect(Math.abs(halfX - x / 2)).toBeLessThan(0.1);
    expect(Math.abs(halfY - y / 2)).toBeLessThan(0.1);
    await page.setViewportSize({width: 640, height: 800});
    await button(page, '적용').click();
    await expect(page.locator('body')).toHaveAttribute('data-result', 'applied');
    await expect(button(page, '위치 보정')).toBeFocused();
    await expect(page.getByRole('textbox')).toHaveValue('원문');
    await page.goto(room + 'b');
    await button(page, '위치 보정').click();
    await expect(page.getByRole('dialog')).toContainText('드래그');
    await page.keyboard.press('Escape');
    await expect(button(page, '위치 보정')).toBeFocused();
    await page.goto(room + 'other');
    await button(page, '위치 보정').click();
    const markers = page.locator('dialog [data-part]');
    const positions = () => markers.evaluateAll(nodes => nodes.map(node =>
      [node.style.left, node.style.top, node.style.width, node.style.height]));
    await expect(markers).toHaveCount(3);
    const initial = await positions();
    await button(page, '전체 보기').click();
    await button(page, '얼굴 확대').click();
    expect(await positions()).toEqual(initial);
    await button(page, '전체 보기').click();
    expect(await position(left)).toBe(applied);
    await left.press('ArrowLeft');
    await page.keyboard.press('Escape');
    await expect(button(page, '위치 보정')).toBeFocused();
    await context.close();
    context = await launch();
    page = context.pages()[0];
    await page.goto(room + 'a');
    await button(page, '위치 보정').click();
    await button(page, '전체 보기').click();
    expect(Number(await page.getByRole('slider', {name: '얼굴 보호선'}).getAttribute('aria-valuenow')))
      .toBeCloseTo(initialTop + 1);
    expect(await position(button(page, '왼쪽 볼'))).toBe(applied);
    await button(page, '다시 지정').click();
    const full = await page.locator('canvas').boundingBox();
    const lower = (x, y) => ({x: full.x + x * full.width, y: full.y + y * full.height});
    await drag(page, lower(.408, .35), lower(.593, .49));
    await expect(button(page, '적용')).toBeEnabled();
    await button(page, '적용').click();
    await expect(page.locator('body')).toHaveAttribute('data-result', 'applied');
    await button(page, '위치 보정').click();
    await button(page, '전체 보기').click();
    const top = await button(page, '머리').evaluate(el => parseFloat(el.style.top));
    expect(top).toBeGreaterThan(35);
    expect(top).toBeLessThan(40);
    await button(page, '취소').click();
    await expect(button(page, '위치 보정')).toBeFocused();
  } finally {
    await context.close();
  }
});

test('T49: resize each manual ellipse, reset one and keep saved sizes on cancel', async ({}, info) => {
  const context = await (await fixture(info))();
  try {
    const page = context.pages()[0];
    await page.goto(room + 'a');
    const click = name => button(page, name).click();
    const slider = name => page.getByRole('slider', {name, exact: true});
    const geometry = () => page.locator('dialog [data-part]').evaluateAll(nodes =>
      nodes.map(({style}) => [style.left, style.top, style.width, style.height]));
    await click('위치 보정');
    await expect(button(page, '원래 크기')).toBeHidden();
    const board = await page.locator('canvas').boundingBox();
    await drag(page, {x: board.x + 45, y: board.y + 55}, {x: board.x + 185, y: board.y + 205});
    await click('전체 보기');
    const before = await geometry();
    const line = slider('얼굴 보호선');
    const boundary = await line.getAttribute('aria-valuenow');
    await slider('머리 세로').press('End');
    await expect(button(page, '적용')).toBeDisabled();
    await click('원래 크기');
    expect(await geometry()).toEqual(before);
    await slider('머리 가로').press('Home');
    await click('왼쪽 볼');
    const track = await slider('왼쪽 볼 세로').boundingBox();
    await drag(page, {x: track.x + track.width * .43, y: track.y + track.height / 2},
      {x: track.x + track.width * .7, y: track.y + track.height / 2});
    await click('오른쪽 볼 크기');
    await slider('오른쪽 볼 가로').press('ArrowRight');
    await slider('오른쪽 볼 세로').press('ArrowLeft');
    await click('원래 크기');
    expect((await geometry())[2]).toEqual(before[2]);
    await slider('오른쪽 볼 가로').press('ArrowRight');
    const edited = await geometry();
    expect(edited.map(z => z.slice(0, 2))).toEqual(before.map(z => z.slice(0, 2)));
    expect(parseFloat(edited[0][2])).toBeCloseTo(parseFloat(before[0][2]) / 4);
    expect(edited[0][3]).toBe(before[0][3]);
    expect(edited[1][2]).toBe(before[1][2]);
    expect(parseFloat(edited[1][3])).toBeGreaterThan(parseFloat(before[1][3]));
    expect(parseFloat(edited[2][2])).toBeCloseTo(parseFloat(before[2][2]) * 1.01);
    expect(edited[2][3]).toBe(before[2][3]);
    await expect(line).toHaveAttribute('aria-valuenow', boundary);
    await click('얼굴 확대');
    await page.getByRole('dialog').screenshot({path: info.outputPath('sizes.png')});
    await page.setViewportSize({width: 320, height: 560});
    await expect(button(page, '적용')).toBeInViewport({ratio: 1});
    await click('적용');
    await page.setViewportSize({width: 640, height: 800});
    await click('위치 보정');
    await slider('머리 가로').press('End');
    await page.keyboard.press('Escape');
    await click('위치 보정');
    await click('전체 보기');
    expect(await geometry()).toEqual(edited);
    await click('다시 지정');
    await expect(button(page, '원래 크기')).toBeHidden();
    await click('취소');
    await expect(page.getByRole('textbox')).toHaveValue('원문');
  } finally { await context.close(); }
});

test('T49: selecting or cancelling a drag on an enlarged edge ellipse preserves its centre', async ({}, info) => {
  const context = await (await fixture(info))();
  try {
    const page = context.pages()[0];
    await page.goto(room + 'a');
    await button(page, '위치 보정').click();
    const canvas = page.locator('canvas');
    const {x, y} = await canvas.boundingBox();
    await drag(page, {x: x + 6, y: y + 50}, {x: x + 146, y: y + 200});
    await button(page, '전체 보기').click();
    const hair = button(page, '머리');
    const centre = () => hair.evaluate(el => [el.style.left, el.style.top]);
    const original = await centre();
    await page.getByRole('slider', {name: '머리 가로'}).press('End');
    await expect(button(page, '적용')).toBeDisabled();
    await button(page, '왼쪽 볼 크기').click();
    await hair.click();
    expect(await centre()).toEqual(original);
    const rect = await hair.boundingBox();
    const cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 35, cy);
    expect(await centre()).not.toEqual(original);
    await canvas.evaluate(el => el.parentElement.addEventListener('pointermove', e => {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }, {once: true}));
    await page.mouse.move(cx + 40, cy);
    await page.mouse.move(cx + 42, cy);
    await page.mouse.up();
    expect(await centre()).toEqual(original);
    await expect(button(page, '적용')).toBeDisabled();
    await button(page, '원래 크기').click();
    await expect(button(page, '적용')).toBeEnabled();
    expect(await centre()).toEqual(original);
  } finally { await context.close(); }
});

test('T37: image switch discards pending preview', async ({}, info) => {
  const context = await (await fixture(info))();
  try {
    const page = context.pages()[0];
    await page.goto(room + 'a');
    await button(page, '위치 보정').click();
    await expect(page.locator('canvas')).toBeVisible();
    const {x, y} = await page.locator('canvas').boundingBox();
    await drag(page, {x: x + 10, y: y + 10}, {x: x + 170, y: y + 170});
    await expect(button(page, '적용')).toBeEnabled();
    await page.locator('img').evaluate(img => img.src = img.src.replace('a.webp', 'b.webp'));
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('body')).toHaveAttribute('data-result', 'cancelled');
    for (const id of ['a', 'b']) {
      await page.goto(room + id);
      await button(page, '위치 보정').click();
      await expect(page.getByRole('dialog')).toContainText('드래그');
    }
  } finally {
    await context.close();
  }
});

test('FR-09: failed storage keeps edited preview and permits an explicit retry', async ({}, info) => {
  const context = await (await fixture(info))();
  try {
    const page = context.pages()[0];
    await page.setViewportSize({width: 320, height: 560});
    await page.goto(room + 'failure');
    await button(page, '위치 보정').click();
    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible();
    const {x, y} = await canvas.boundingBox();
    await drag(page, {x: x + 120, y: y + 130}, {x: x + 10, y: y + 12});
    const right = button(page, '오른쪽 볼');
    await right.press('ArrowDown');
    await button(page, '전체 보기').click();
    // Scrolling the dialog to reach Apply moves the canvas and marker together.
    const cheekBox = () => right.evaluate(marker => {
      const origin = marker.getRootNode().querySelector('canvas').getBoundingClientRect();
      const {x, y, width, height} = marker.getBoundingClientRect();
      return {x: x - origin.x, y: y - origin.y, width, height};
    });
    const before = await cheekBox();
    await button(page, '적용').click();
    await expect(page.getByRole('status')).toContainText('저장하지 못했어요');
    // Wait through layout and delivery of the observed resize, not just the DOM write.
    await page.locator('img').evaluate(async image => {
      image.width = 180;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    expect(await cheekBox()).toEqual(before);
    await expect(page.locator('body')).toHaveAttribute('data-attempts', '1');
    await expect(button(page, '적용')).toBeEnabled();
    await expect(page.getByRole('status')).toContainText('다시 적용', {timeout: 500});
    await button(page, '적용').click();
    await expect(page.locator('body')).toHaveAttribute('data-result', 'applied');
    await expect(page.locator('body')).toHaveAttribute('data-attempts', '2');
    await button(page, '위치 보정').click();
    await button(page, '전체 보기').click();
    expect(await cheekBox()).toEqual(before);
  } finally {
    await context.close();
  }
});

test('FR-09: cropped hair requires redraw even when only a cheek moves', async ({}, info) => {
  const face = zonesForFace({bounds: {x: 380, y: 20, width: 380, height: 420},
    anchors: [[490, 160], [650, 160], [580, 320]]}, 1152, 2048);
  const context = await (await fixture(info, face))();
  try {
    const page = context.pages()[0];
    await page.goto(room + 'a');
    await button(page, '위치 보정').click();
    await button(page, '왼쪽 볼').press('ArrowRight');
    await expect(button(page, '적용')).toBeDisabled();
    await expect(page.locator('body')).not.toHaveAttribute('data-attempts', '1');
    await expect(page.getByRole('status')).toContainText('다시 지정', {timeout: 500});
    await button(page, '다시 지정').click();
    const {x, y} = await page.locator('canvas').boundingBox();
    const box = await page.locator('canvas').boundingBox();
    await drag(page, {x: x + 70, y}, {x: x + 180, y: y + box.height * 440 / 2048});
    const checkHair = async () => {
      await button(page, '전체 보기').click();
      const [top, height] = await button(page, '머리').evaluate(el =>
        [el.style.top, el.style.height].map(value => parseFloat(value) * 2048 / 100));
      expect(top - height / 2).toBeGreaterThan(0);
      expect(top + height / 2).toBeLessThan(20);
    };
    await checkHair();
    await expect(page.getByRole('status')).toBeEmpty();
    await button(page, '적용').click();
    await expect(page.locator('body')).toHaveAttribute('data-result', 'applied');
    await expect(page.locator('body')).toHaveAttribute('data-attempts', '1');
    await button(page, '위치 보정').click();
    await checkHair();
  } finally { await context.close(); }
});

for (const y of [0, -5]) test('T48: explicitly move the boundary after a clipped detection at y=' + y, async ({}, info) => {
  const face = zonesForFace({bounds: {x: 380, y, width: 380, height: 420},
    anchors: [[490, 160], [650, 160], [580, 320]]}, 1152, 2048);
  const context = await (await fixture(info, face))();
  try {
    const page = context.pages()[0];
    await page.goto(room + 'a');
    await button(page, '위치 보정').click();
    const line = page.getByRole('slider', {name: '얼굴 보호선'});
    await expect(button(page, '적용')).toBeDisabled();
    if (y === 0) await button(page, '다시 지정').click();
    await expect(line).toBeHidden();
    const box = await page.locator('canvas').boundingBox();
    await drag(page, {x: box.x + 70, y: box.y + 1}, {x: box.x + 170, y: box.y + 90});
    await expect(line).toHaveAttribute('aria-valuenow', '0');
    await expect(page.getByRole('status')).toContainText('보호선');
    await expect(button(page, '적용')).toBeDisabled();
    const grip = await line.locator('span').boundingBox();
    const start = {x: grip.x + grip.width / 2, y: grip.y + grip.height / 2};
    await drag(page, start, {x: start.x + 20, y: start.y + 110});
    await expect(button(page, '적용')).toBeEnabled();
    const height = () => line.evaluate(el => Number(el.getAttribute('aria-valuenow')));
    const moved = await height();
    await line.press('ArrowUp');
    expect(await height()).toBeCloseTo(moved - 1);
    await line.press('Shift+ArrowDown');
    expect(await height()).toBeCloseTo(moved + 9);
    await button(page, '전체 보기').click();
    expect(await height()).toBeCloseTo(moved + 9);
    await button(page, '적용').click();
    await button(page, '위치 보정').click();
    expect(await height()).toBeCloseTo(moved + 9);
    await line.press('ArrowDown');
    await button(page, '취소').click();
    await expect(page.locator('body')).toHaveAttribute('data-result', 'cancelled');
    await button(page, '위치 보정').click();
    expect(await height()).toBeCloseTo(moved + 9);
  } finally { await context.close(); }
});
