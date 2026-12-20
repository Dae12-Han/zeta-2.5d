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
  const js = ['official-calibration.js', 'official-calibration-store.js', 'official-calibration-view.js'];
  for (const file of js) await copyFile(path.join('src/zeta', file), path.join(folder, file));
  await writeFile(path.join(folder, 'manifest.json'), JSON.stringify({
    manifest_version, name, version, key, permissions,
    content_scripts: [{...content_scripts[0], js: [...js, 'fixture.js']}]
  }));
  await writeFile(path.join(folder, 'fixture.js'), `
    const store = ZetaOfficialCalibrationStore.createCalibrationStore(chrome.storage.local);
    const image = document.querySelector('img');
    const opener = document.querySelector('button');
    let rejectSave = location.pathname.endsWith('/failure');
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
        save(value) {
          document.body.dataset.attempts = String(Number(document.body.dataset.attempts || 0) + 1);
          if (rejectSave) {
            rejectSave = false;
            throw Error('quota');
          }
          return store.write(url, value);
        }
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
    await button(page, '오른쪽 볼').press('ArrowDown');
    await button(page, '전체 보기').click();
    const before = await button(page, '오른쪽 볼').boundingBox();
    await button(page, '적용').click();
    await expect(page.getByRole('status')).toContainText('저장하지 못했어요');
    // Wait through layout and delivery of the observed resize, not just the DOM write.
    await page.locator('img').evaluate(async image => {
      image.width = 180;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    expect(await button(page, '오른쪽 볼').boundingBox()).toEqual(before);
    await expect(page.locator('body')).toHaveAttribute('data-attempts', '1');
    await expect(button(page, '적용')).toBeEnabled();
    await expect(page.getByRole('status')).toContainText('다시 적용', {timeout: 500});
    await button(page, '적용').click();
    await expect(page.locator('body')).toHaveAttribute('data-result', 'applied');
    await expect(page.locator('body')).toHaveAttribute('data-attempts', '2');
    await button(page, '위치 보정').click();
    await button(page, '전체 보기').click();
    expect(await button(page, '오른쪽 볼').boundingBox()).toEqual(before);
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

for (const y of [0, -5]) test('FR-09: no space above the face at y=' + y, async ({}, info) => {
  const face = zonesForFace({bounds: {x: 380, y, width: 380, height: 420},
    anchors: [[490, 160], [650, 160], [580, 320]]}, 1152, 2048);
  const context = await (await fixture(info, face))();
  try {
    const page = context.pages()[0];
    await page.goto(room + 'a');
    await button(page, '위치 보정').click();
    await expect(page.getByRole('status')).toContainText('보정을 적용할 수 없어요');
    await expect(button(page, '적용')).toBeDisabled();
    await expect(button(page, '다시 지정')).toBeDisabled();
    await expect(page.getByRole('dialog')).not.toContainText('드래그');
    const box = await page.locator('canvas').boundingBox();
    await drag(page, {x: box.x + 40, y: box.y + 1}, {x: box.x + 190, y: box.y + 150});
    await expect(page.getByRole('status')).toContainText('보정을 적용할 수 없어요');
    await expect(button(page, '적용')).toBeDisabled();
    await button(page, '취소').click();
    await expect(page.locator('body')).toHaveAttribute('data-result', 'cancelled');
  } finally { await context.close(); }
});
