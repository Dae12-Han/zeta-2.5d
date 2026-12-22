import {test, expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

// Isolated stage 2. Replace the DOM mask and player with a single fixed image
// patch and an action recorder. Only this test page reads rendered pixels.
async function stage(page, kind = 'sample', realtime = false) {
  const url = 'data:image/webp;base64,' + await readFile('assets/characters/base.webp', 'base64');
  await page.setContent('<style>body{margin:0;background:#334155}</style><canvas></canvas>');
  await page.addScriptTag({path: 'src/zeta/official-touch-math.js'});
  await page.addScriptTag({path: 'src/zeta/official-hair.js'});
  await page.addScriptTag({path: 'src/zeta/official-touch-surface-layout.js'});
  await page.addScriptTag({path: 'src/zeta/official-touch-surface.js'});
  await page.addScriptTag({path: 'src/zeta/official-hair-view.js'});
  await page.evaluate(async ({url, kind, realtime}) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const dpr = devicePixelRatio;
    const stage = document.querySelector('canvas');
    stage.width = 320 * dpr;
    stage.height = 300 * dpr;
    stage.style.cssText = 'width:320px;height:300px;pointer-events:none';
    const ctx = stage.getContext('2d', {willReadFrequently: true});
    const small = kind === 'small';
    const zone = {
      part: 'hair', x: 160, y: 90, rx: small ? 12 : 60, ry: small ? 6 : 30,
      faceWidth: small ? 34 : 170, faceTop: 132,
      source: {x: 0, y: 0, width: 320, height: 300}
    };
    const target = {token: Symbol(), zone};
    if (kind === 'sample') {
      ctx.drawImage(image, 390, 55, 320, 300, 0, 0, stage.width, stage.height);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.fillRect(0, 0, stage.width, stage.height);
      if (small) {
        ctx.clearRect(159 * dpr, 89 * dpr, 2 * dpr, 2 * dpr);
        ctx.fillStyle = 'rgba(0,0,0,.5)';
        ctx.fillRect(159 * dpr, 89 * dpr, 2 * dpr, 2 * dpr);
      }
    }
    const pixels = () => ctx.getImageData(0, 0, stage.width, stage.height).data;
    const before = pixels();
    const log = {actions: [], paints: 0, closed: 0, crops: 0, peak: 0};
    const callbacks = new Map();
    let time = 0, index = 0;
    const clock = {
      now: () => time,
      after: () => () => {},
      request(fn) { callbacks.set(++index, fn); return index; },
      cancel(id) { callbacks.delete(id); }
    };
    const view = ZetaOfficialHairView.createHairView({
      ...(realtime ? {} : clock),
      openSurface({patch, token}) {
        if (token !== target.token) return null;
        const texture = document.createElement('canvas');
        texture.width = patch.width * dpr;
        texture.height = patch.height * dpr;
        const x = patch.left * dpr, y = patch.top * dpr;
        const {width, height} = texture;
        texture.getContext('2d').drawImage(stage, x, y, width, height, 0, 0, width, height);
        log.crops++;
        const canvas = texture.cloneNode();
        const replace = source => {
          ctx.clearRect(x, y, width, height);
          ctx.drawImage(source, x, y);
        };
        return {
          texture, ctx: canvas.getContext('2d'),
          offset() {
            const rect = stage.getBoundingClientRect();
            return {x: rect.x, y: rect.y};
          },
          publish() { replace(canvas); log.paints++; return true; },
          dispose() {
            replace(texture);
            log.closed++;
            log.closedAt = performance.now();
          }
        };
      }
    });
    const session = ZetaOfficialHair.createHairSession({
      ...view,
      begin: () => ({
        valid: () => true, cancel() {}, commit(id) { log.actions.push(id); return false; },
        watchView: () => ({valid: () => true, dispose() {}})
      }),
      prepare(data) {
        return view.prepare({...data, painted(field, options) {
          log.peak = Math.max(...field.map(v => Math.hypot(v.x, v.y)));
          data.painted(field, options);
        }});
      }
    });
    function tick(ms) {
      time = ms;
      const batch = [...callbacks.values()];
      callbacks.clear();
      batch.forEach(fn => fn());
    }
    function compare(reference = before) {
      const after = pixels();
      let outside = 0, face = 0, left = 0, right = 0, max = 0, alpha = 0;
      let mass = 0, moment = 0;
      for (let i = 0; i < after.length; i += 4) {
        const x = (i / 4 % stage.width + .5) / dpr, y = (Math.floor(i / 4 / stage.width) + .5) / dpr;
        if (small) {
          mass += 255 - after[i];
          moment += (x - zone.x) * (255 - after[i]);
        }
        let diff = 0;
        for (let k = 0; k < 4; k++) diff = Math.max(diff, Math.abs(reference[i+k] - after[i+k]));
        alpha = Math.max(alpha, Math.abs(after[i+3] - reference[i+3]));
        max = Math.max(max, diff);
        if (diff <= 2) continue;
        if (y >= zone.faceTop) face++;
        if (Math.hypot((x - zone.x) / zone.rx, (y - zone.y) / zone.ry) > 1) outside++;
        if (x < zone.x - 10) left++;
        if (x > zone.x + 10) right++;
      }
      return {outside, face, left, right, max, alpha, shift: mass ? moment / mass : 0};
    }
    const p = (dx = 0) => ({id: 1, x: zone.x + dx, y: zone.y});
    window.fixture = {target, p, session, tick, compare, pixels, log, stage};
  }, {url, kind, realtime});
}

for (const scale of [1, 2]) {
  test.describe('M2 at DPR ' + scale, () => {
    test.use({deviceScaleFactor: scale, viewport: {width: 420, height: 320}});

    test('only the hair under the hand moves, including after translation', async ({page}) => {
      await stage(page);
      const result = await page.evaluate(() => {
        const {session, p, target, tick, compare, stage, log} = window.fixture;
        session.down(p(), target);
        session.move(p(-36));
        tick(16);
        const left = compare();
        session.move(p(36));
        tick(32);
        const right = compare();
        stage.style.transform = 'translateX(72px)';
        tick(48);
        const translated = compare();
        session.cancel();
        return {left, right, translated, restored: compare(), log};
      });
      for (const frame of [result.left, result.right, result.translated]) {
        expect(frame.face).toBe(0);
        expect(frame.outside).toBe(0);
      }
      for (const frame of [result.left, result.translated]) {
        expect(frame.left).toBeGreaterThan(100);
        expect(frame.right).toBe(0);
      }
      expect(result.right.right).toBeGreaterThan(100);
      expect(result.right.left).toBe(0);
      expect(result.restored.max).toBeLessThanOrEqual(2);
      expect(result.log.peak).toBeLessThanOrEqual(5.1);
      expect(result.log).toMatchObject({actions: [], crops: 1, paints: 3, closed: 1});
    });

    test('fast edge return, early re-grab and outside release', async ({page}) => {
      await stage(page);
      const result = await page.evaluate(() => {
        const {session, p, target, tick, compare, pixels, log} = window.fixture;
        session.down(p(59), target);
        session.move(p(59), [p(70)]);
        session.up(p(59), target);
        tick(16);
        const first = compare();
        tick(80);
        const previous = pixels();
        session.down(p(), target);
        const jump = compare(previous).max;
        session.move(p(-30));
        tick(160);
        const next = compare();
        session.up(p(70), null);
        tick(200);
        return {first, jump, next, restored: compare(), log};
      });
      expect(result.first.right).toBeGreaterThan(100);
      expect(result.first.outside).toBe(0);
      expect(result.jump).toBeLessThanOrEqual(2);
      expect(result.next.left).toBeGreaterThan(100);
      expect(result.restored.max).toBeLessThanOrEqual(2);
      expect(result.log).toMatchObject({actions: ['M2'], crops: 2, closed: 2});
    });

    test('a tap after a completed round trip visibly presses the hair again', async ({page}) => {
      await stage(page);
      const result = await page.evaluate(() => {
        const {session, p, target, tick, compare, log} = window.fixture;
        session.down(p(59), target);
        session.move(p(59), [p(70)]);
        tick(16);
        const first = compare();
        tick(32);
        session.up(p(59), target);
        tick(48);
        const rest = compare();
        session.down(p(59), target);
        tick(80);
        session.up(p(59), target);
        tick(96);
        const tap = compare();
        tick(210);
        return {first, rest, tap, restored: compare(), log};
      });
      expect(result.first.right).toBeGreaterThan(100);
      expect(result.rest.max).toBeLessThanOrEqual(2);
      expect(result.tap.right).toBeGreaterThan(0);
      expect(result.tap.outside).toBe(0);
      expect(result.restored.max).toBeLessThanOrEqual(2);
      expect(result.log).toMatchObject({actions: ['M2'], closed: 2});
    });

    for (const delay of [null, 0, 1]) {
      const gesture = delay == null ? 'tap' : 'round trip at ' + delay + 'ms';
      test(gesture + ' on the left during recovery on the right', async ({page}) => {
        await stage(page);
        const result = await page.evaluate(delay => {
          const {session, p, target, tick, compare, log} = window.fixture;
          session.down(p(), target);
          session.move(p(36));
          tick(0);
          session.up(p(36), target);
          tick(48);
          const before = compare();
          session.down(p(-40), target);
          if (delay != null) session.move(p(-40), [p(-50)]);
          tick(48 + (delay ?? 16));
          const first = compare();
          tick(80);
          const held = compare();
          tick(96);
          session.up(p(-40), target);
          tick(112);
          const released = compare();
          tick(326);
          return {before, first, held, released, restored: compare(), log};
        }, delay);
        expect(result.before.left).toBe(0);
        expect(result.first.right).toBeGreaterThan(0);
        expect(result.held.left).toBe(0);
        const pulse = delay == null ? result.released : result.first;
        expect(pulse.left).toBeGreaterThan(0);
        expect(pulse.right).toBeGreaterThan(0);
        expect(pulse.outside).toBe(0);
        if (delay != null) expect(result.released.left).toBe(0);
        expect(result.restored.max).toBeLessThanOrEqual(2);
        expect(result.log).toMatchObject({actions: delay == null ? ['M2'] : ['M2', 'M2'], closed: 2});
      });
    }

    test('a reversed re-grab settles without bouncing back to the old side', async ({page}) => {
      await stage(page, 'small');
      const shifts = await page.evaluate(() => {
        const {session, p, target, tick, compare} = window.fixture;
        session.down(p(-8), target);
        session.up(p(), target);
        tick(48);
        const start = compare().shift;
        session.down(p(8), target);
        session.move(p(8), [p()]);
        return [start, ...[64, 80, 96, 112, 128].map(ms => { tick(ms); return compare().shift; })];
      });
      expect(shifts[0]).toBeGreaterThan(.4);
      expect(shifts[1]).toBeLessThan(-.4);
      for (const shift of shifts.slice(2)) expect(shift).toBeLessThanOrEqual(.01);
      expect(shifts.at(-1)).toBeCloseTo(0);
    });

    test('a split edge return during re-grab is visible once', async ({page}) => {
      await stage(page);
      const result = await page.evaluate(() => {
        const {session, p, target, tick, compare, log} = window.fixture;
        session.down(p(), target);
        session.up(p(36), target);
        tick(48);
        session.down(p(-59), target);
        session.move(p(-67));
        tick(49);
        const outward = compare();
        session.move(p(-59));
        tick(80);
        const back = compare();
        tick(96);
        const held = compare();
        session.up(p(-59), target);
        tick(112);
        const released = compare();
        tick(326);
        return {outward, back, held, released, restored: compare(), log};
      });
      const {outward, back, held, released, restored, log} = result;
      expect([outward, back, held, released].filter(frame => frame.left > 0)).toHaveLength(1);
      expect(Math.max(outward.left, back.left)).toBeGreaterThan(100);
      expect(back.right).toBeGreaterThan(0);
      expect(back.outside).toBe(0);
      expect(restored.max).toBeLessThanOrEqual(2);
      expect(log).toMatchObject({actions: ['M2', 'M2'], closed: 2});
    });

    test('a near return fades the old side without consuming the pending excursion', async ({page}) => {
      await stage(page);
      const result = await page.evaluate(() => {
        const {session, p, target, tick, compare, log} = window.fixture;
        session.down(p(), target);
        session.up(p(36), target);
        tick(48);
        session.down(p(-59), target);
        session.move(p(-58.75), [p(-67)]);
        const fade = [48, 64, 80, 96, 112].map(ms => {
          tick(ms);
          return compare();
        });
        session.move(p(-59));
        tick(128);
        const pulse = compare();
        tick(144);
        const held = compare();
        session.up(p(-59), target);
        tick(374);
        return {fade, pulse, held, restored: compare(), log};
      });
      const {fade, pulse, held, restored, log} = result;
      for (const [i, frame] of fade.entries()) {
        if (i) expect(frame.right).toBeLessThan(fade[i - 1].right);
        expect(frame.left).toBe(0);
      }
      expect(pulse.right).toBe(0);
      expect(pulse.left).toBeGreaterThan(100);
      expect(pulse.outside).toBe(0);
      expect(held.left).toBe(0);
      expect(restored.max).toBeLessThanOrEqual(2);
      expect(log).toMatchObject({actions: ['M2', 'M2'], closed: 2});
    });

    test('a near return is visible on the first stroke and after full recovery', async ({page}) => {
      await stage(page, 'small');
      const {strokes, log} = await page.evaluate(() => {
        const {session, p, target, tick, compare, log} = window.fixture;
        const near = p(-8 + 1 / 64);
        const strokes = ['separate', 'coalesced', 'early release'].map((mode, i) => {
          const start = i * 400;
          tick(start);
          session.down(p(-8), target);
          if (mode === 'coalesced') session.move(near, [p()]);
          else {
            session.move(p());
            session.move(near);
          }
          if (mode === 'early release') session.up(near, target);
          else {
            tick(start + 16);
            tick(start + 96);
            session.move(p(-8));
          }
          tick(start + (mode === 'early release' ? 16 : 112));
          const pulse = compare();
          if (mode !== 'early release') {
            tick(start + 128);
            session.up(p(-8), target);
          }
          tick(start + 144);
          const after = compare();
          tick(start + 370);
          return {mode, pulse, after, restored: compare()};
        });
        return {strokes, log};
      });
      for (const {mode, pulse, after, restored} of strokes) {
        expect(pulse.shift, mode).toBeGreaterThan(.5);
        expect(pulse.outside).toBe(0);
        if (mode !== 'early release') expect(after.max).toBeLessThanOrEqual(2);
        expect(restored.max).toBeLessThanOrEqual(2);
      }
      expect(log).toMatchObject({actions: ['M2', 'M2', 'M2'], closed: 3});
    });

    test('a pending round trip moves the small marker once before or after the blend ends', async ({page}) => {
      for (const delay of [64, 80, 96]) {
        await stage(page, 'small');
        const result = await page.evaluate(delay => {
          const {session, p, target, tick, compare, log} = window.fixture;
          session.down(p(8), target);
          session.up(p(), target);
          tick(48);
          const initial = compare().shift;
          session.down(p(-8), target);
          session.move(p());
          session.move(p(-8 + 1 / 64));
          for (let ms = 16; ms <= delay; ms += 16) tick(48 + ms);
          const before = compare().shift;
          session.move(p(-8));
          tick(48 + delay + 16);
          const pulse = compare();
          tick(48 + delay + 32);
          const held = compare();
          session.up(p(-8), target);
          tick(48 + delay + 48);
          const released = compare();
          tick(450);
          return {initial, before, pulse, held, released, restored: compare(), log};
        }, delay);
        expect(result.initial).toBeLessThan(-.4);
        expect(result.before).toBeLessThanOrEqual(.01);
        expect(result.pulse.shift, 'return after ' + delay + 'ms').toBeGreaterThan(.5);
        expect(result.pulse.outside).toBe(0);
        for (const frame of [result.held, result.released, result.restored]) {
          expect(frame.max).toBeLessThanOrEqual(2);
        }
        expect(result.log).toMatchObject({actions: ['M2', 'M2'], closed: 2});
      }
    });

    for (const kind of ['translucent', 'small']) {
      test(kind + ' patch preserves alpha and recovers', async ({page}) => {
        await stage(page, kind);
        const result = await page.evaluate(() => {
          const {session, p, target, tick, compare, log} = window.fixture;
          session.down(p(-8), target);
          session.move(p());
          tick(16);
          const during = compare();
          session.up(p(), target);
          tick(246);
          return {during, after: compare(), log};
        });
        expect(result.log.paints).toBeGreaterThan(0);
        expect(result.during.alpha).toBeLessThanOrEqual(2);
        expect(result.during.outside).toBe(0);
        if (kind === 'small') {
          expect(result.during.shift).toBeGreaterThan(.5);
          expect(result.during.shift).toBeLessThanOrEqual(1.1);
        } else {
          expect(result.during.max).toBeLessThanOrEqual(2);
        }
        expect(result.after.max).toBeLessThanOrEqual(2);
        expect(result.log).toMatchObject({actions: ['M2'], closed: 1});
      });
    }
  });
}

test('requestAnimationFrame restores the patch on both tap and drag', async ({page}) => {
  await stage(page, 'sample', true);
  for (const distance of [0, 20]) {
    const result = await page.evaluate(async dx => {
      const {session, p, target, compare, log} = window.fixture;
      const closed = log.closed, paints = log.paints;
      session.down(p(), target);
      const start = performance.now();
      session.up(p(dx), target);
      while (log.closed === closed && performance.now() - start < 1000) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      return {elapsed: log.closedAt - start, paints: log.paints - paints, after: compare(), actions: log.actions};
    }, distance);
    expect(result.paints).toBeGreaterThan(0);
    expect(result.actions).toEqual(distance ? ['M2'] : []);
    expect(result.after.max).toBeLessThanOrEqual(2);
    console.log('M2 recovery', distance ? 'drag' : 'tap', result.elapsed, 'ms');
    expect(result.elapsed).toBeGreaterThanOrEqual(distance ? 230 : 130);
    expect(result.elapsed).toBeLessThanOrEqual(distance ? 250 : 150);
  }
});
