import {chromium, expect, test} from '@playwright/test';

const demo = new URL('../../docs/demos/cheek-reaction.html', import.meta.url);

// Measure the dark outer contour on the actual screenshots. A changed skin
// pixel or a moving guide alone should not pass as an outward pull.
async function contours(page, centers) {
  const screenshot = await page.screenshot();
  return page.evaluate(async ({png, centers}) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return centers.map(({x, y}) => {
      const row = ctx.getImageData(x, y + 9, 65, 1).data;
      let edge = 0;
      for (let i = 1; i < 65; i++) if (row[i * 4] < row[edge * 4]) edge = i;
      return edge;
    });
  }, {png: screenshot.toString('base64'), centers});
}

test('offline cheek comparison moves three outlines by visibly different amounts', async () => {
  const browser = await chromium.launch({channel: 'chromium'});
  try {
    const page = await browser.newPage({viewport: {width: 1300, height: 850}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(demo.href);
    await expect(page.locator('#pull')).toBeEnabled();
    const centers = await page.locator('i:last-child').evaluateAll(markers => markers.map(el => {
      const r = el.getBoundingClientRect();
      return {x: r.x + r.width / 2, y: r.y + r.height / 2};
    }));
    expect(centers).toHaveLength(3);
    await page.locator('#guide').uncheck();
    const before = await contours(page, centers);
    const {x, y} = centers[1];
    await page.mouse.move(x - 9, y);
    await page.mouse.down();
    await page.mouse.move(x + 26, y);
    const patches = page.locator('.portrait canvas');
    await expect(patches).toHaveCount(3);
    const [base, natural, soft] = (await contours(page, centers)).map((edge, i) => edge - before[i]);
    expect(base).toBeLessThan(6);
    expect(natural).toBeGreaterThan(base + 8);
    expect(soft).toBeGreaterThan(natural + 4);
    await page.mouse.up();
    await expect(page.locator('output')).toContainText('당기기');
    await expect(patches).toHaveCount(0);
    expect(await contours(page, centers)).toEqual(before);
    await page.locator('#slow').check();
    await page.locator('#pull').click();
    await expect(patches).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(patches).toHaveCount(0);
    await expect(page.locator('output')).toHaveText('조작 취소');
    await page.locator('#poke').click();
    await expect(page.locator('output')).toContainText('찌르기');
    await expect(patches).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally { await browser.close(); }
});

test('the narrow layout accepts a tap on the third portrait and clears all layers', async () => {
  const browser = await chromium.launch({channel: 'chromium'});
  try {
    const page = await browser.newPage({hasTouch: true, viewport: {width: 390, height: 844}});
    await page.goto(demo.href);
    await expect(page.locator('#poke')).toBeEnabled();
    const marker = page.locator('article').last().locator('i').first();
    await expect(marker).toBeInViewport();
    const box = await marker.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('output')).toHaveText('왼쪽 볼 · 찌르기');
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(await page.locator('img').evaluateAll(images => images.every(img => !img.style.maskImage))).toBe(true);
  } finally { await browser.close(); }
});
