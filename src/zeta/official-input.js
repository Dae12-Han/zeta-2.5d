// Classic script in Chrome's isolated world. No page messaging or send capability.
(() => {
'use strict';
const {composeDraft} = typeof module === 'object' && module.exports
 ? require('./official-draft.js') : globalThis.ZetaOfficialDraft;
const EDITORS = 'textarea,[contenteditable="true"],[contenteditable="plaintext-only"]';
// Bare contenteditable counts for ambiguity but is not a supported write target.
const EDITOR_CANDIDATES = EDITORS + ',[contenteditable=""]';
const PROMPT = '행동이나 대사를 입력하세요';

function fail(code, message) {
 throw Object.assign(new Error(message), {code});
}

function writable(input) {
 return input && !input.closest('[inert]') && !input.matches(':disabled') && !input.readOnly &&
  input.getAttribute('aria-disabled') !== 'true' && input.getAttribute('aria-readonly') !== 'true';
}

function findEditor(doc, binding) {
 // Keep proof of each rich editor's prompt within this room. An ambiguous
 // lookup must not make a still-visible draft disappear from the next count.
 const richLabels = binding.richLabels ??= new WeakMap();
 const visible = [...doc.querySelectorAll(EDITOR_CANDIDATES)].filter(input =>
  input.isConnected && input.getClientRects().length &&
  input.checkVisibility({checkOpacity: true, checkVisibilityCSS: true}));
 const matches = visible.filter(input => {
  const label = input.getAttribute('aria-label') || '';
  const hints = ['placeholder', 'data-placeholder'].map(key => input.getAttribute(key) || '');
  // Rich text editors may put their empty-state prompt on a child paragraph.
  for (const child of input.querySelectorAll('[data-placeholder]')) hints.push(child.getAttribute('data-placeholder'));
  if (label.includes(PROMPT) || hints.some(hint => hint.includes(PROMPT))) {
   if (input.isContentEditable) richLabels.set(input, label);
   return true;
  }
  // Only the empty-state prompt may disappear. Never trust the label alone.
  if (input.isContentEditable && richLabels.get(input) === label && !hints.some(Boolean)) return true;
  richLabels.delete(input);
  return false;
 });
 const node = matches.length === 1 && matches[0].matches(EDITORS) ? matches[0] : null;
 return {node, hasVisibleEditor: visible.length > 0};
}

function officialEditor(doc, binding = {}) {
 return findEditor(doc, binding).node;
}

function read(input) {
 if (input.tagName === 'TEXTAREA') return input.value;
 // Chromium inserts before the final caret placeholder (a <br> or a
 // pre-wrap newline). Keep preceding hard breaks and empty paragraphs.
 const lineText = text => text.replace(/\r\n/g, '\n').replace(/\n$/, '');
 // Chromium separates adjacent paragraphs with two newlines in innerText,
 // and wraps new lines after bare inline text in divs. Count each boundary once.
 const blocks = [...input.childNodes];
 const isBlock = node => node.nodeName === 'P' || node.nodeName === 'DIV';
 const first = blocks.findIndex(isBlock);
 if (first < 0 || !blocks.slice(first).every(isBlock)) return lineText(input.innerText);
 const lines = blocks.slice(first).map(block => lineText(block.innerText));
 if (first > 0) {
  const prefix = blocks.slice(0, first).map(node => {
   if (node.nodeName === 'BR') return '\n';
   return node.nodeType === Node.TEXT_NODE ? node.data : node.innerText;
  }).join('');
  lines.unshift(lineText(prefix));
 }
 return lines.join('\n');
}

function appendAction(draft, action, limit) {
 const result = composeDraft(draft, action, limit);
 if (result.error === 'invalid_action') fail(result.error, '한 줄의 행동 지문이 필요해요.');
 if (result.error === 'too_long') fail(result.error, '입력 한도를 넘어요. 글을 줄여 주세요.');
 return result.text;
}

function createOfficialComposer({doc = document, signal, binding = {}}) {
 function editorState() {
  const state = findEditor(doc, binding);
  binding.node = state.node;
  return state;
 }
 const editor = () => editorState().node;
 // Typing can remove the empty-state prompt before the first gesture.
 doc.addEventListener('beforeinput', event => {
  if (event.target.isContentEditable && event.target !== binding.node) editor();
 }, {capture: true, signal});
 let composing = false;
 doc.addEventListener('compositionstart', event => {
  if (event.target.closest?.(EDITORS)) composing = event.target;
 }, {capture: true, signal});
 doc.addEventListener('compositionend', () => { composing = false; }, {capture: true, signal});

 function checkCurrent(isCurrent) {
  if (signal?.aborted || !isCurrent()) fail('room_changed', '장면이 바뀌었어요. 지금 인물에게 다시 터치해 주세요.');
  if (doc.visibilityState === 'hidden') fail('inactive_tab', '제타 플레이 화면을 열고 다시 담아 주세요.');
 }

 function checkBeforeWrite(isCurrent) {
  checkCurrent(isCurrent);
  if (composing?.isConnected) fail('composing', '글자 입력을 마친 뒤 다시 담아 주세요.');
 }

 return {
  editor,
  editorState,
  isComposing: () => Boolean(composing?.isConnected),
  async stage(action, isCurrent, initialEditor) {
   checkBeforeWrite(isCurrent);
   const input = editor();
   if (!writable(input)) fail('no_composer', '제타에서 답장을 입력할 수 있을 때 다시 담아 주세요.');
   if (initialEditor && input !== initialEditor) fail('draft_changed', '답장 입력창이 바뀌었어요. 내용을 확인한 뒤 다시 담아 주세요.');
   const before = read(input);
   const text = appendAction(before, action, input.maxLength >= 0 ? input.maxLength : undefined);
   if (text === before) return {text, changed: false};
   input.focus({preventScroll: true});
   checkBeforeWrite(isCurrent);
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

   // A cancelled or length-limited beforeinput may have no matching input.
   // Follow edits only while they start from the last confirmed draft.
   let expected = text, pending;
   function beforeEdit(event) {
    pending = event.isTrusted && read(input) === expected ? event : null;
   }
   function afterEdit(event) {
    if (event.isTrusted && pending && !pending.defaultPrevented) expected = read(input);
    pending = null;
   }
   input.addEventListener('beforeinput', beforeEdit, true);
   input.addEventListener('input', afterEdit, true);
   try {
    await new Promise(resolve => view.setTimeout(resolve, 80));
   } finally {
    input.removeEventListener('beforeinput', beforeEdit, true);
    input.removeEventListener('input', afterEdit, true);
   }
   checkCurrent(isCurrent);
   if (editor() !== input || read(input) !== expected) {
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
