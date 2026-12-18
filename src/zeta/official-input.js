// Classic script in Chrome's isolated world. No page messaging or send capability.
(() => {
'use strict';
const EDITORS = 'textarea,[contenteditable="true"],[contenteditable="plaintext-only"]';
const PROMPT = '행동이나 대사를 입력하세요';

function fail(code, message) {
 throw Object.assign(new Error(message), {code});
}

function officialEditor(doc) {
 const matches = [...doc.querySelectorAll(EDITORS)].filter(input => {
  if (!input.isConnected || !input.getClientRects().length || input.disabled || input.readOnly ||
      input.getAttribute('aria-disabled') === 'true' || input.getAttribute('aria-readonly') === 'true' ||
      !input.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})) return false;
  const hints = ['placeholder', 'data-placeholder', 'aria-label'].map(key => input.getAttribute(key) || '');
  // Rich text editors may put their empty-state prompt on a child paragraph.
  for (const child of input.querySelectorAll('[data-placeholder]')) hints.push(child.getAttribute('data-placeholder'));
  return hints.some(hint => hint.includes(PROMPT));
 });
 return matches.length === 1 ? matches[0] : null;
}

function read(input) {
 if (input.tagName === 'TEXTAREA') return input.value;
 // Browsers expose an empty rich editor's placeholder <br> as a newline.
 if (!input.textContent && input.querySelectorAll('br').length === 1) return '';
 return input.innerText.replace(/\r\n/g, '\n');
}

function appendAction(draft, action, limit = 5000) {
 if (typeof action !== 'string' || !action.trim() || /[\r\n]/.test(action)) {
  fail('invalid_action', '한 줄의 행동 지문이 필요해요.');
 }
 const last = draft.split(/\r?\n/).findLast(line => line.trim());
 if (last === action) return draft;
 const next = draft + (draft && !draft.endsWith('\n') ? '\n' : '') + action;
 if (next.length > limit) fail('too_long', '입력 한도를 넘어요. 글을 줄여 주세요.');
 return next;
}

function createOfficialComposer({doc = document, signal}) {
 let composing = false;
 doc.addEventListener('compositionstart', event => {
  if (event.target.closest?.(EDITORS)) composing = event.target;
 }, {capture: true, signal});
 doc.addEventListener('compositionend', () => { composing = false; }, {capture: true, signal});

 function check(isCurrent) {
  if (signal?.aborted || !isCurrent()) fail('room_changed', '장면이 바뀌었어요. 지금 인물에게 다시 터치해 주세요.');
  if (doc.visibilityState === 'hidden') fail('inactive_tab', '제타 플레이 화면을 열고 다시 담아 주세요.');
  if (composing?.isConnected) fail('composing', '글자 입력을 마친 뒤 다시 담아 주세요.');
 }

 return {
  async stage(action, isCurrent) {
   check(isCurrent);
   const input = officialEditor(doc);
   if (!input) fail('no_composer', '제타에서 답장 입력창을 연 뒤 다시 담아 주세요.');
   const before = read(input);
   const text = appendAction(before, action, input.maxLength >= 0 ? input.maxLength : 5000);
   if (text === before) return {text, changed: false};
   input.focus({preventScroll: true});
   check(isCurrent);
   if (officialEditor(doc) !== input || read(input) !== before) {
    fail('draft_changed', '입력 내용이 바뀌었어요. 내용을 확인한 뒤 다시 담아 주세요.');
   }

   const view = doc.defaultView;
   if (input.tagName === 'TEXTAREA') {
    Object.getOwnPropertyDescriptor(view.HTMLTextAreaElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new view.InputEvent('input', {bubbles: true, composed: true, inputType: 'insertText', data: null}));
   } else {
    // A native editing transaction updates controlled rich text state and keeps undo.
    // Only append the new action; never replace the user's existing DOM or formatting.
    const selection = doc.getSelection();
    const range = doc.createRange();
    range.selectNodeContents(input);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    const suffix = text.slice(before.length);
    if (!doc.execCommand('insertText', false, suffix)) {
     fail('write_rejected', '입력창에 담지 못했어요. 초안을 확인해 주세요.');
    }
   }

   // React and rich text editors can reject an edit after the native input event.
   await new Promise(resolve => view.setTimeout(resolve, 80));
   check(isCurrent);
   if (officialEditor(doc) !== input || read(input) !== text) {
    fail('write_rejected', '입력창이 바뀌었어요. 담긴 문장을 직접 확인해 주세요.');
   }
   return {text, changed: true};
  }
 };
}

const api = {appendAction, officialEditor, createOfficialComposer};
if (typeof module === 'object' && module.exports) module.exports = api;
else globalThis.ZetaOfficialInput = Object.freeze(api);
})();
