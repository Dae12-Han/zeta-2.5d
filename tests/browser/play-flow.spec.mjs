import {test as base, expect, chromium} from '@playwright/test';
import path from 'node:path';
import {readFile} from 'node:fs/promises';

const root = process.cwd();
const extension = path.join(root, 'dist/extension');
const roomURL = 'https://zeta-ai.io/ko/rooms/ci-play-flow';

const test = base.extend({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      viewport: {width: 1280, height: 900},
      args: [
        '--disable-extensions-except=' + extension,
        '--load-extension=' + extension,
      ],
    });
    // Keep the simulated avatar response small enough for software WebGL on CI.
    // The packaged face detector and gesture renderer still run normally.
    const imagePage = context.pages()[0] || await context.newPage();
    const original = await readFile(path.join(root, 'assets/characters/base.webp'));
    const avatarData = await imagePage.evaluate(async source => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png').split(',')[1];
    }, 'data:image/webp;base64,' + original.toString('base64'));
    const avatar = Buffer.from(avatarData, 'base64');
    await context.route('https://zeta-ai.io/**', async route => {
      const script = new URL(route.request().url()).pathname === '/ci-room.mjs';
      await route.fulfill({
        path: path.join(root, 'tests/browser/room.' + (script ? 'mjs' : 'html')),
        contentType: script ? 'text/javascript' : 'text/html',
      });
    });
    await context.route('https://image.zeta-ai.io/**', async route => {
      const portrait = new URL(route.request().url()).pathname.startsWith('/profile-image/');
      await route.fulfill({
        ...(portrait ? {body: avatar} : {path: path.join(root, 'assets/backgrounds/evening-room.png')}),
        contentType: 'image/png',
        headers: {'access-control-allow-origin': '*'},
      });
    });
    try {await use(context);}
    finally {await context.close();}
  },
});

test.afterEach(async ({context}, info) => {
  if (info.status === info.expectedStatus) return;
  for (const [index, page] of context.pages().entries()) {
    if (page.isClosed() || page.url() === 'about:blank') continue;
    const file = info.outputPath('failure-' + index + '.png');
    await page.screenshot({path: file, timeout: 5000}).then(() =>
      info.attach('실패 화면 ' + index, {path: file, contentType: 'image/png'})
    ).catch(error => console.error('실패 캡처 저장 오류', error.message));
  }
});

function scene(page) {
  return page.frameLocator('[data-zeta-scene] iframe');
}

async function openScene(page) {
  await page.getByRole('button', {name: '✧ 터치 장면', exact: true}).click();
  const frame = scene(page);
  await expect(frame.locator('#novel')).toBeVisible();
  await expect(frame.locator('#gesture-demo')).toHaveAttribute('data-ready', 'true');
  return frame;
}

async function assertBackdrop(frame) {
  const canvas = frame.locator('[data-room-backdrop]');
  await expect(canvas).toBeVisible();
  // A visible but blank canvas or a CSS-hidden parent must fail too.
  await expect.poll(() => canvas.evaluate(node => {
    const pixel = node.getContext('2d').getImageData(node.width / 2, node.height / 2, 1, 1).data;
    const bounds = node.getBoundingClientRect();
    let displayed = true;
    for (let parent = node; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      displayed &&= style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0;
    }
    return displayed && bounds.width > 100 && bounds.height > 100 && pixel[3] > 0;
  })).toBe(true);
}

test('삽화·터치·전송·새 답변·재열기 동안 배경 유지', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(roomURL);
  let frame = await openScene(page);
  await assertBackdrop(frame);
  await expect(frame.locator('[data-line]')).toHaveText('같이 한 장면 더 읽어 볼까?');
  await frame.getByRole('button', {name: '다음 대사', exact: true}).click();
  await expect(frame.locator('#reading-portrait img')).toHaveAttribute('alt', '답변 속 삽화');
  await assertBackdrop(frame);
  await frame.getByRole('button', {name: '다음 장면', exact: true}).click();
  await expect(frame.locator('[data-line]')).toHaveText('삽화 다음에도 이야기가 이어져.');

  await frame.locator('#scene-touch').click();
  await frame.locator('[data-gesture-mode="cheek"]').click();
  const spot = await frame.locator('[data-hotspot]').first().boundingBox();
  expect(spot).not.toBeNull();
  await page.mouse.move(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await page.mouse.down();
  await page.mouse.move(spot.x - 160, spot.y + 20, {steps: 3});
  await page.mouse.up();
  await expect(frame.locator('[data-action-chip]')).toContainText('볼');
  await assertBackdrop(frame);
  await expect(frame.locator('body')).toHaveAttribute('data-touch-open', 'false');
  await frame.locator('[data-action-chip]').click();
  const reply = frame.getByRole('textbox', {name: '답장 입력'});
  const action = await reply.inputValue();
  expect(action).toContain('볼');
  await reply.fill(action + '\n조금 더 같이 있자.');
  await frame.locator('#send').click();
  await expect(page.locator('#sent-count')).toHaveText('1');
  await expect(frame.locator('[data-line]')).toContainText('네 답장 잘 받았어.', {timeout: 15000});
  await assertBackdrop(frame);
  await page.getByRole('button', {name: '장면 닫고 제타로 돌아가기'}).click();
  await page.locator('#hide-opening').click();
  frame = await openScene(page);
  await assertBackdrop(frame);
  await expect(frame.locator('[data-line]')).toContainText('네 답장 잘 받았어.');
  expect(errors).toEqual([]);
});

test('패널에서 전체 화면으로 옮긴 뒤 초안과 배경 복원', async ({page, context}) => {
  await page.goto(roomURL);
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const id = new URL(worker.url()).host;
  const panel = await context.newPage();
  await panel.goto('chrome-extension://' + id + '/src/scene/panel.html?novel=1');
  await page.bringToFront();
  await expect(panel.locator('#novel')).toBeVisible();
  await assertBackdrop(panel);
  await panel.locator('#compose-open').click();
  await panel.getByRole('textbox', {name: '답장 입력'}).fill('아직 보내지 않은 대사');
  await panel.locator('#scene-fullscreen').click();
  const full = scene(page);
  await expect(full.getByRole('textbox', {name: '답장 입력'})).toHaveValue('아직 보내지 않은 대사');
  await assertBackdrop(full);
  // The overlay's close button requests a state handoff back to the panel.
  await page.getByRole('button', {name: '장면 닫고 제타로 돌아가기'}).click();
  await expect(page.locator('[data-zeta-scene]')).toHaveCount(0);
  await expect(panel.getByRole('textbox', {name: '답장 입력'})).toHaveValue('아직 보내지 않은 대사');
  await assertBackdrop(panel);
  await expect(page.locator('#sent-count')).toHaveText('0');
});

test('좁은 읽기 화면에서 볼이 손을 따라오고 확인 후에만 초안에 담긴다', async ({page}) => {
  await page.setViewportSize({width: 320, height: 500});
  await page.goto(roomURL);
  await page.locator('textarea[name="message"]').fill('아직 보내지 않은 대사');
  const frame = await openScene(page);
  const line = frame.locator('[data-line]');
  await expect(line).toHaveText('같이 한 장면 더 읽어 볼까?');
  const handle = frame.getByRole('button', {name: '왼쪽 볼 살짝 당기기', exact: true});
  const portrait = frame.locator('#gesture-demo .gr-stage');
  const gesture = frame.locator('#gesture-demo');
  const add = frame.getByRole('button', {name: '손길 담기', exact: true});
  await expect(handle).toBeVisible();
  const before = await portrait.boundingBox();
  const spot = await handle.boundingBox();
  expect(spot.width).toBeGreaterThanOrEqual(36);

  const x = spot.x + spot.width / 2 - 8;
  const y = spot.y + spot.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 10, y, {steps: 3});
  await expect.poll(async () => Math.abs(Number(await gesture.getAttribute('data-pull-x')))).toBeGreaterThan(.002);
  const firstPull = Math.abs(Number(await gesture.getAttribute('data-pull-x')));
  await page.mouse.move(x - 34, y + 4, {steps: 5});
  await expect.poll(async () => Math.abs(Number(await gesture.getAttribute('data-pull-x')))).toBeGreaterThan(firstPull);
  await expect(line).toHaveText('같이 한 장면 더 읽어 볼까?');
  await expect(frame.locator('body')).toHaveAttribute('data-touch-open', 'false');
  await expect(add).toBeHidden();
  await page.mouse.up();

  await expect(add).toBeVisible();
  await expect(gesture).toHaveAttribute('data-pull-x', '0.0000');
  await expect.poll(() => portrait.boundingBox()).toEqual(before);
  await expect(page.locator('textarea[name="message"]')).toHaveValue('아직 보내지 않은 대사');
  await expect(page.locator('#sent-count')).toHaveText('0');

  await add.click();
  const reply = frame.getByRole('textbox', {name: '답장 입력'});
  await expect(reply).toBeVisible();
  await expect(reply).toHaveValue(/볼.*당겼다가 놓는다.*\n아직 보내지 않은 대사/s);
  await expect(page.locator('#sent-count')).toHaveText('0');
});
