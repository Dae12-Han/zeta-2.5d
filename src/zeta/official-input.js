// Classic script in Chrome's isolated world. No page messaging or send capability.
(() => {
'use strict';
const EDITORS = 'textarea,[contenteditable="true"],[contenteditable="plaintext-only"]';
const PROMPT = '행동이나 대사를 입력하세요';

function fail(code, message) {
 throw Object.assign(new Error(message), {code});
}

function writable(input) {
 return input && !input.closest('[inert]') && !input.matches(':disabled') && !input.readOnly &&
  input.getAttribute('aria-disabled') !== 'true' && input.getAttribute('aria-readonly') !== 'true';
}

function officialEditor(doc, binding = {}) {
 const matches = [...doc.querySelectorAll(EDITORS)].filter(input => {
  if (!input.isConnected || !input.getClientRects().length ||
      !input.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})) return false;
  const label = input.getAttribute('aria-label') || '';
  const hints = ['placeholder', 'data-placeholder'].map(key => input.getAttribute(key) || '');
  // Rich text editors may put their empty-state prompt on a child paragraph.
  for (const child of input.querySelectorAll('[data-placeholder]')) hints.push(child.getAttribute('data-placeholder'));
  if (label.includes(PROMPT) || hints.some(hint => hint.includes(PROMPT))) return true;
  // Only the empty-state prompt may disappear. Never trust the label alone.
  return input === binding.node && input.isContentEditable &&
   label === binding.label && !hints.some(Boolean);
 });
 return matches.length === 1 ? matches[0] : null;
}

function read(input) {
 if (input.tagName === 'TEXTAREA') return input.value;
 // Chromium separates adjacent paragraphs with two newlines in innerText.
 // Preserve explicit blank paragraphs while counting each boundary once.
 const blocks = [...input.childNodes];
 if (blocks.length && blocks.every(node => node.nodeName === 'P')) {
  return blocks.map(p => !p.textContent && p.querySelectorAll('br').length === 1 ? '' : p.innerText).join('\n');
 }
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

function createOfficialComposer({doc = document, signal, binding = {}}) {
 function editor() {
  const node = officialEditor(doc, binding);
  binding.node = node;
  binding.label = node?.getAttribute('aria-label') || '';
  return node;
 }
 // Typing can remove the empty-state prompt before the first gesture.
 doc.addEventListener('beforeinput', event => {
  if (event.target.isContentEditable && event.target !== binding.node) editor();
 }, {capture: true, signal});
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
  editor,
  isComposing: () => Boolean(composing?.isConnected),
  async stage(action, isCurrent) {
   check(isCurrent);
   const input = editor();
   if (!writable(input)) fail('no_composer', '제타에서 답장을 입력할 수 있을 때 다시 담아 주세요.');
   const before = read(input);
   const text = appendAction(before, action, input.maxLength >= 0 ? input.maxLength : 5000);
   if (text === before) return {text, changed: false};
   input.focus({preventScroll: true});
   check(isCurrent);
   if (editor() !== input || !writable(input) || read(input) !== before) {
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
   if (editor() !== input || read(input) !== text) {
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
