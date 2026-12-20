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
    const [base, mid, natural] = (await contours(page, centers)).map((edge, i) => edge - before[i]);
    expect(base).toBeLessThan(6);
    expect(mid).toBeGreaterThan(base + 3);
    expect(natural).toBeGreaterThan(mid + 2);
    await page.mouse.up();
    await expect(page.locator('output')).toContainText('당기기');
    await expect(patches).toHaveCount(0);
    expect(await contours(page, centers)).toEqual(before);
    await page.locator('#slow').check();
    await page.locator('#pull').click();
    await expect(patches).toHaveCount(3);
    await page.selectOption('#comparison', 'original');
    await expect(patches).toHaveCount(0);
    await expect(page.locator('h2 span')).toHaveText(['01', '02', '03']);
    await page.mouse.move(x - 9, y);
    await page.mouse.down();
    await page.mouse.move(x + 26, y);
    await expect(patches).toHaveCount(3);
    const [current, unchanged, soft] = (await contours(page, centers)).map((edge, i) => edge - before[i]);
    expect(current).toBe(base);
    expect(Math.abs(unchanged - natural)).toBeLessThanOrEqual(1);
    expect(soft).toBeGreaterThan(unchanged + 4);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(patches).toHaveCount(0);
    await expect(page.locator('output')).toHaveText('조작 취소');
    await page.selectOption('#comparison', 'mid');
    await expect(page.locator('h2 span')).toHaveText(['01', '1.5', '02']);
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

test('T27: both cheeks of all three offline portraits match the default renderer and detector', async () => {
  const browser = await chromium.launch({channel: 'chromium'});
  try {
    const page = await browser.newPage({viewport: {width: 1300, height: 850}});
    // Serve local files on one intercepted origin for the detector modules and pixel comparisons.
    await page.route('**/*', route => {
      const {origin, pathname} = new URL(route.request().url());
      if (origin !== 'http://localhost' || !/^\/(assets|docs|src|vendor)\//.test(pathname)) return route.abort();
      return route.fulfill({path: '.' + pathname});
    });
    await page.goto('http://localhost/docs/demos/cheek-reaction.html');
    await page.locator('#guide').uncheck();
    const faces = await page.evaluate(async () => {
      const {FaceAuto} = await import('/src/character/face-auto.mjs');
      const {zonesForFace} = await import('/src/character/official-zones.mjs');
      const detector = new FaceAuto();
      const results = [];
      for (const {path, ...snapshot} of window.cheekFaces) {
        const bitmap = await createImageBitmap(await (await fetch(path)).blob());
        const face = await detector.detect(bitmap);
        const live = zonesForFace(face, bitmap.width, bitmap.height);
        bitmap.close();
        results.push({live, snapshot});
      }
      return results;
    });
    expect(faces).toHaveLength(3);
    for (const [i, {live, snapshot}] of faces.entries()) {
      await page.selectOption('#character', String(i));
      await expect(page.locator('#pull')).toBeEnabled();
      const panel = page.locator('article[data-id="1.5"]');
      for (const side of [1, 2]) {
        const zone = live.zones[side], cached = snapshot.zones[side];
        for (const key of ['x', 'y', 'rx', 'ry']) expect(Math.abs(zone[key] - cached[key])).toBeLessThan(2);
        expect(zone.shape.x).toBeCloseTo(cached.shape.x, 1);
        expect(zone.shape.y).toBeCloseTo(cached.shape.y, 1);
        expect(zone.shape.fixed).toHaveLength(cached.shape.fixed.length);
        for (const [j, value] of zone.shape.fixed.flat().entries()) {
          expect(value).toBeCloseTo(cached.shape.fixed.flat()[j], 1);
        }
        const box = await panel.locator('i').nth(side - 1).boundingBox();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        const dx = side === 1 ? -30 : 30;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y);
        const canvas = panel.locator('canvas');
        await expect(canvas).toBeVisible();
        const pixels = await canvas.evaluate(el => el.toDataURL());
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await expect(page.locator('canvas')).toHaveCount(0);
        const actual = await panel.evaluate(async (article, {snapshot, side, dx}) => {
          const image = article.querySelector('img');
          const {left, top, width, height} = image.getBoundingClientRect();
          const zone = ZetaOfficialHoverPolicy.project(snapshot, {left, top, width, height}, getComputedStyle(image).objectPosition)[side];
          const token = Symbol();
          const view = ZetaOfficialCheekView.createCheekView({
            openSurface: frame => frame.token === token ? ZetaOfficialTouchSurface.openSurface({image, zone: frame.zone}) : null
          });
          const generation = 1;
          const result = await new Promise((resolve, reject) => {
            if (!view.prepare({generation, zone, token, valid: () => true, stop: reject,
              painted: () => resolve(article.querySelector('canvas').toDataURL())})) reject(Error('setup'));
            view.present({generation, zone, dx, dy: 0});
          });
          view.reset(generation);
          const painted = ZetaOfficialCheek.reactionZone(zone);
          const fixed = zone.shape.fixed.every(([x, y]) => ZetaOfficialCheek.falloff(painted,
            zone.x + x * zone.faceWidth - painted.x, zone.y + y * zone.faceWidth - painted.y) === 0);
          return {result, fixed};
        }, {snapshot, side, dx});
        expect(actual.fixed).toBe(true);
        expect(actual.result === pixels).toBe(true);
      }
    }
  } finally { await browser.close(); }
});
