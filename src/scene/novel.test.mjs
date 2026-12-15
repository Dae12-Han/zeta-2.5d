import test from 'node:test';
import assert from 'node:assert/strict';
import { NovelView } from './novel.mjs';

test('clicking the continue control advances an illustration without a dialogue line', (t) => {
  const elements = new Map();
  const select = (selector) => {
    if (!elements.has(selector)) {
      elements.set(selector, Object.assign(new EventTarget(), {
        dataset: {},
        querySelector: select,
        setAttribute() {}
      }));
    }
    return elements.get(selector);
  };
  globalThis.document = { querySelector: select };
  globalThis.innerWidth = 400;
  t.after(() => {
    delete globalThis.document;
    delete globalThis.innerWidth;
  });

  const view = new NovelView({});
  const illustration = { id: 'image', kind: 'illustration', text: '' };
  const next = { id: 'speech', kind: 'speech', text: '다음 대사' };
  view.timeline.update([illustration, next], { fromBeginning: true });
  view.atStart = true;
  view.reveal.set(illustration.id, illustration.text, 0);
  view.line.hidden = true;
  view.render = () => {};
  view.updateCue();

  assert.match(view.cue.textContent, /클릭하여 계속/);
  view.cue.dispatchEvent(new Event('click'));
  assert.equal(view.timeline.current, next);
});
