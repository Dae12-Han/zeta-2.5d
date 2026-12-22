(() => {
  'use strict';

  const REQUEST_TIMEOUT = 15000;

  function createDetectorClient({root}) {
    const url = chrome.runtime.getURL('src/character/detect.html');
    const origin = new URL(url).origin;
    let frame, channel, active;
    let ready = false, transferred = false, disposed = false;
    let nextId = 0;

    function closeTransport() {
      if (channel) {
        channel.port1.onmessage = null;
        channel.port1.close();
        if (!transferred) channel.port2.close();
        channel = null;
      }
      if (frame) {
        frame.onload = null;
        frame.remove();
        frame = null;
      }
      ready = false;
      transferred = false;
    }

    function finish(request, result, abort = false) {
      if (!request || request !== active) return;
      active = null;
      clearTimeout(request.timer);
      // The detector interprets null as an abort of its current request.
      if (abort && request.sent) {
        try {
          channel.port1.postMessage(null);
        } catch {
          closeTransport();
        }
      }
      request.resolve(result);
    }

    function failTransport() {
      finish(active, {face: null});
      closeTransport();
    }

    function submit() {
      if (!ready || !active || active.sent) return;
      active.sent = true;
      try {
        channel.port1.postMessage(active.message);
      } catch {
        failTransport();
      }
    }

    function onMessage({data}) {
      if (data?.ready === true) {
        ready = true;
        submit();
      } else if (data && active?.sent && data.id === active.message.id) {
        const {face, bands, coverage, stage} = data;
        finish(active, {face, bands, coverage, stage});
      }
    }

    function openTransport() {
      frame = root.ownerDocument.createElement('iframe');
      frame.hidden = true;
      frame.tabIndex = -1;
      frame.setAttribute('aria-hidden', 'true');
      frame.src = url;
      channel = new MessageChannel();
      channel.port1.onmessage = onMessage;
      frame.onload = () => {
        frame.onload = null;
        try {
          frame.contentWindow.postMessage('zeta-face-port', origin, [channel.port2]);
          transferred = true;
        } catch {
          failTransport();
        }
      };
      root.append(frame);
    }

    function detect({url, eyesOnly, outline}) {
      if (disposed) return {promise: Promise.resolve(null), cancel() {}};
      finish(active, null, true);
      const message = {id: ++nextId, url, outline};
      if (eyesOnly) message.eyesOnly = true;
      const request = {message, sent: false};
      const promise = new Promise(resolve => { request.resolve = resolve; });
      active = request;
      request.timer = setTimeout(() => finish(request, {face: null}, true), REQUEST_TIMEOUT);
      try {
        if (!frame) openTransport();
        submit();
      } catch {
        failTransport();
      }
      return {promise, cancel: () => finish(request, null, true)};
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      finish(active, null, true);
      closeTransport();
    }

    return {detect, dispose};
  }

  const api = {createDetectorClient};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialDetectorClient = Object.freeze(api);
})();
