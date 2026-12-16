import {targetedAction} from './gesture-catalog.mjs';

/** composer.stage(action) writes a draft only. It must never submit a reply. */
export function createTouchReply({name, composer, isCurrent}) {
 let candidate = null;
 let busy = false;
 let disposed = false;

 function checkCurrent() {
  if (disposed || !isCurrent()) {
   throw Object.assign(new Error('장면이 바뀌었어요. 지금 인물에게 다시 터치해 주세요.'), {code: 'room_changed'});
  }
 }

 return {
  get candidate() { return candidate; },
  get busy() { return busy; },
  preview({mode, action}) {
   checkCurrent();
   candidate = Object.freeze({mode, text: targetedAction(action, mode, name)});
   return candidate;
  },
  async stage() {
   checkCurrent();
   if (busy || !candidate) return null;
   const selected = candidate;
   busy = true;
   try {
    const result = await composer.stage(selected.text);
    checkCurrent();
    if (candidate === selected) candidate = null;
    return result;
   } finally {
    busy = false;
   }
  },
  dispose() { disposed = true; candidate = null; }
 };
}
