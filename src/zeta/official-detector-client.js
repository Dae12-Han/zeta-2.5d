(() => {
  'use strict';

  const TIMEOUT_MS = 15000;

  function createDetectorClient({root}) {
    let connection, active;
    let nextId = 0;
    let disposed = false;

    function disconnect() {
      if (!connection) return;
      const {frame, port, peer, load, transferred} = connection;
      connection = null;
      frame.removeEventListener('load', load);
      port.onmessage = null;
      port.close();
      if (!transferred) peer.close();
      frame.remove();
    }

    function settle(job, data) {
      if (!job || active !== job) return;
      active = null;
      clearTimeout(job.timer);
      if (!data && job.sent) {
        try { connection.port.postMessage(null); }
        catch { disconnect(); }
      }
      job.resolve({face: data?.face ?? null, bands: data?.bands, coverage: data?.coverage, stage: data?.stage});
    }

    function failConnection() {
      disconnect();
      settle(active, {face: null});
    }

    function send() {
      if (!connection?.ready || !active || active.sent) return;
      try {
        connection.port.postMessage(active.message);
        active.sent = true;
      } catch {
        failConnection();
      }
    }

    function connect() {
      const frame = document.createElement('iframe');
      frame.hidden = true;
      frame.tabIndex = -1;
      frame.setAttribute('aria-hidden', 'true');
      const url = chrome.runtime.getURL('src/character/detect.html');
      frame.src = url;
      const {port1: port, port2: peer} = new MessageChannel();
      const link = {frame, port, peer, load, transferred: false, ready: false};
      connection = link;

      function load() {
        if (connection !== link) return;
        try {
          frame.contentWindow.postMessage('zeta-face-port', new URL(url).origin, [peer]);
          link.transferred = true;
        } catch {
          failConnection();
        }
      }

      port.onmessage = ({data}) => {
        if (connection !== link || !data) return;
        if (data.ready === true) {
          link.ready = true;
          send();
        } else if (active?.sent && data.id === active.message.id) {
          settle(active, data);
        }
      };
      frame.addEventListener('load', load, {once: true});
      root.append(frame);
    }

    function detect({url, coverageOnly, outline}) {
      if (disposed) return {promise: Promise.resolve({face: null, bands: undefined, coverage: undefined, stage: undefined}), cancel() {}};
      // The frame runs a single inference. A stale handle must never cancel its successor.
      settle(active);
      const message = {id: ++nextId, url, outline};
      if (coverageOnly) message.coverageOnly = true;
      const job = {message, sent: false};
      active = job;
      const promise = new Promise(resolve => { job.resolve = resolve; });
      const cancel = () => settle(job);
      job.timer = setTimeout(cancel, TIMEOUT_MS);
      try {
        if (!connection) connect();
        send();
      } catch {
        failConnection();
      }
      return {promise, cancel};
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      settle(active);
      disconnect();
    }

    return {detect, dispose};
  }

  const api = {createDetectorClient};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ZetaOfficialDetectorClient = Object.freeze(api);
})();
