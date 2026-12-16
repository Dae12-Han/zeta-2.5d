import {gestureCatalog,nativeGestureHint} from '../touch/gesture-catalog.mjs';

export function mountOfficialControls({shadow, name, reply, onMode, signal}) {
 const style = document.createElement('style');
 style.textContent = `
  .touch-tools { position:fixed; top:max(64px,env(safe-area-inset-top)); left:8px;
   width:min(280px,calc(100vw - 16px)); pointer-events:none; color:#fff; font:14px/1.5 system-ui; }
  .touch-tools button,.touch-tools select { font:inherit; color:inherit; background:#29232f;
   border:1px solid #cdb9d0; border-radius:12px; min-height:44px; padding:8px 12px; cursor:pointer; }
  .touch-tools button:focus-visible,.touch-tools select:focus-visible { outline:3px solid #f2d5b3; outline-offset:2px; }
  .touch-tools button:disabled { opacity:.6; cursor:default; }
  .touch-tools > button,.touch-card { pointer-events:auto; }
  .touch-card { margin-top:6px; padding:10px; background:#201b27f5; border:1px solid #887590; border-radius:14px; max-height:calc(100dvh - 136px); overflow-y:auto; overscroll-behavior:contain; }
  .touch-card[hidden] { display:none; }
  .touch-card label { display:block; margin-bottom:4px; }
  .touch-card select { width:100%; font-size:16px; }
  .touch-card p { margin:8px 0; overflow-wrap:break-word; }
  .touch-card [data-preview] { white-space:pre-wrap; }
  .touch-card .touch-actions { display:flex; gap:8px; flex-wrap:wrap; }
 `;
 const tools = document.createElement('section');
 tools.className = 'touch-tools';
 tools.setAttribute('aria-label', name + ' 터치와 답장 초안');
 // Only static markup is parsed. Character names and drafts use textContent.
 tools.innerHTML = `<button type="button" aria-expanded="false" aria-controls="touch-card">터치 동작</button>
  <div class="touch-card" id="touch-card" hidden>
   <label for="native-touch-mode">터치 동작 선택</label><select id="native-touch-mode"></select>
   <p data-hint></p><p data-preview hidden></p>
   <div class="touch-actions"><button type="button" data-stage hidden>답장에 담기</button>
   <button type="button" data-close>접기</button></div>
   <p role="status" aria-live="polite">동작 후 답장에 담을 수 있어요.</p>
  </div>`;
 const toggle = tools.firstElementChild;
 const card = tools.querySelector('.touch-card');
 const select = tools.querySelector('select');
 const hint = tools.querySelector('[data-hint]');
 const preview = tools.querySelector('[data-preview]');
 const stage = tools.querySelector('[data-stage]');
 const status = tools.querySelector('[role="status"]');
 for (const [mode, config] of Object.entries(gestureCatalog)) {
  select.add(new Option(config.label, mode));
 }
 select.value = 'cheek';
 function setOpen(open) {
  card.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
 }
 function updateHint() {
  hint.textContent = nativeGestureHint(select.value);
 }
 toggle.addEventListener('click', () => setOpen(card.hidden), {signal});
 tools.querySelector('[data-close]').addEventListener('click', () => {setOpen(false); toggle.focus();}, {signal});
 select.addEventListener('change', () => {updateHint(); onMode(select.value); setOpen(false);}, {signal});
 tools.addEventListener('keydown', event => {
  event.stopPropagation();
  if (event.key === 'Escape') {setOpen(false); toggle.focus();}
 }, {signal});
 for (const type of ['pointerdown', 'pointerup', 'click']) {
  tools.addEventListener(type, event => event.stopPropagation(), {signal});
 }
 stage.addEventListener('click', async () => {
  if (reply.busy) return;
  stage.disabled = true;
  try {
   const result = await reply.stage();
   if (signal.aborted || !result) return;
   status.textContent = '답장 입력창에 담았어요. 내용을 확인하고 제타에서 전송해 주세요.';
   preview.hidden = !reply.candidate;
   stage.hidden = !reply.candidate;
   toggle.textContent = reply.candidate ? '행동 초안 확인' : '터치 동작';
  } catch (error) {
   if (!signal.aborted) status.textContent = error.message;
  } finally {
   stage.disabled = false;
  }
 }, {signal});
 updateHint();
 shadow.append(style, tools);
 return {
  showCandidate(candidate) {
   preview.textContent = candidate.text;
   preview.hidden = false;
   stage.hidden = false;
   toggle.textContent = '행동 초안 확인';
   status.textContent = '행동을 확인한 뒤 답장에 담아 주세요.';
   // Keep the face clear while the spring returns and the user grabs it again.
  }
 };
}
