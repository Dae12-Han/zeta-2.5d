import test from 'node:test';
import assert from 'node:assert/strict';
import { NovelView } from './novel.mjs';

test('the next arrow advances an illustration without a dialogue line', (t) => {
  const elements = new Map();
  const select = (selector) => {
    if (!elements.has(selector)) {
      elements.set(selector, Object.assign(new EventTarget(), {
        dataset: {},
        querySelector: select,
        getAttribute(name) { return this[name]??null; },
        setAttribute(name,value) { this[name]=value; }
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
  view.notifyRead = () => {};
  view.updateNavigation();

  assert.equal(view.next.disabled,false);
  assert.equal(view.next.getAttribute('aria-label'),'다음 장면');
  view.next.dispatchEvent(new Event('click'));
  assert.equal(view.timeline.current, next);

  view.reveal.set(next.id,next.text,0);
  view.updateNavigation();
  assert.equal(view.next.disabled,false);
  assert.equal(view.next.getAttribute('aria-label'),'대사 바로 읽기');
  view.next.dispatchEvent(new Event('click'));
  assert.equal(view.line.textContent,next.text);
  assert.equal(view.next.disabled,true);
});
