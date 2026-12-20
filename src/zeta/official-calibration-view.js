(() => {
  'use strict';

  const labels = {hair: '머리', left: '왼쪽 볼', right: '오른쪽 볼'};
  const arrows = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};

  function openCalibration({image, session, opener, signal, onClose}) {
    if (signal.aborted) return;
    const host = document.createElement('div');
    const root = host.attachShadow({mode: 'open'});
    root.innerHTML = `
      <style>
        :host{all:initial}
        dialog{box-sizing:border-box;width:min(440px,96vw);max-width:96vw;max-height:96vh;
          padding:16px;border:1px solid #ffffff26;border-radius:20px;background:#201f2b;
          color:white;font:14px/1.5 system-ui,sans-serif;text-align:center}
        dialog::backdrop{background:#11101b99}
        h2{margin:0;font-size:17px}
        p{margin:6px 0 12px;color:#ddd9ec;word-break:keep-all}
        section{position:relative;margin:auto;touch-action:none;user-select:none;
          background:#14131d;border-radius:10px;cursor:crosshair}
        canvas{display:block;width:100%;height:100%}
        button{font:inherit;color:inherit;padding:8px 10px;border:0;border-radius:12px;
          background:#ffffff18;cursor:pointer}
        button:focus-visible{outline:3px solid #ffe299;outline-offset:2px}
        section button{position:absolute;transform:translate(-50%,-50%);color:white;cursor:move;
          padding:0;border-radius:50%;border:1.5px solid #c2acff;background:#907aff45;
          font:bold 12px system-ui;text-shadow:0 1px 3px #000;white-space:nowrap}
        section button::after{content:attr(aria-label);position:absolute;top:calc(100% + 4px);
          left:50%;transform:translateX(-50%);background:#201f2bcc;padding:2px 6px;
          border-radius:8px;pointer-events:none}
        section button[data-part=hair]::after{top:auto;bottom:calc(100% + 4px)}
        section button:focus{border-color:#ffe299;z-index:1}
        section.invalid button{border-color:#ff978d}
        aside{position:absolute;box-sizing:border-box;border:1px dashed white;background:#ae98ff30}
        output{display:block;min-height:21px;color:#ffb3ac;margin:8px 0}
        footer{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
        footer button:nth-child(2){margin-right:auto}
        footer button:last-child{background:#c9bbff;color:#211b35;font-weight:bold}
        button:disabled{opacity:.45;cursor:default}
      </style>
      <dialog aria-labelledby="title" aria-describedby="hint" lang="ko">
        <h2 id="title">얼굴 위치 보정</h2>
        <p id="hint"></p>
        <section><canvas aria-hidden="true"></canvas><aside hidden></aside></section>
        <output role="status"></output>
        <footer><button>다시 지정</button><button>전체 보기</button><button>취소</button><button>적용</button></footer>
      </dialog>`;
    const dialog = root.querySelector('dialog');
    const board = root.querySelector('section');
    const box = root.querySelector('aside');
    const canvas = root.querySelector('canvas');
    const status = root.querySelector('output');
    const hint = root.querySelector('p');
    const [redraw, zoom, cancel, apply] = root.querySelectorAll('footer button');
    const width = image.naturalWidth, height = image.naturalHeight;
    const whole = {x: 0, y: 0, w: width, h: height};
    let crop = whole;

    // Keep a stable crop while moving a marker. Full view allows larger corrections.
    function showImage(face) {
      crop = whole;
      if (face) {
        const min = axis => Math.min(...face.zones.map(z => z[axis] - z['r' + axis]));
        const max = axis => Math.max(...face.zones.map(z => z[axis] + z['r' + axis]));
        const side = Math.max(face.faceWidth, max('x') - min('x'), max('y') - min('y')) * 1.7;
        const w = Math.min(width, side), h = Math.min(height, side);
        const origin = (axis, limit, span) =>
          Math.max(0, Math.min(limit - span, (min(axis) + max(axis) - span) / 2));
        crop = {x: origin('x', width, w), y: origin('y', height, h), w, h};
      }
      const {x, y, w, h} = crop;
      const scale = Math.min(1, 1024 / Math.max(w, h));
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      // Keep natural coordinates even when the decoded srcset has higher density.
      const sx = canvas.width / w, sy = canvas.height / h;
      canvas.getContext('2d').drawImage(image, -x * sx, -y * sy, width * sx, height * sy);
      board.style.width = 'min(100%, ' + 54 * w / h + 'vh)';
      board.style.aspectRatio = w + '/' + h;
      zoom.textContent = face ? '전체 보기' : '얼굴 확대';
    }

    let drawing = !session.face, drag, closed = false;
    const markers = {};
    for (const [part, label] of Object.entries(labels)) {
      const button = document.createElement('button');
      button.setAttribute('aria-label', label);
      button.dataset.part = part;
      button.addEventListener('keydown', event => {
        const delta = arrows[event.key];
        if (!event.isTrusted || !delta || drag || session.saving || drawing) return;
        event.preventDefault();
        const zone = session.face.zones.find(z => z.part === part);
        move(zone, delta[0], delta[1]);
        render();
      });
      markers[part] = button;
      board.append(button);
    }

    function move(zone, dx, dy) {
      session.move(zone.part, {x: zone.x + dx, y: zone.y + dy});
      const next = session.face.zones.find(z => z.part === zone.part);
      if (next.x - next.rx < crop.x || next.y - next.ry < crop.y ||
          next.x + next.rx > crop.x + crop.w || next.y + next.ry > crop.y + crop.h) {
        if (!drag && crop !== whole) showImage(null);
      }
    }

    function position(element, x, y, w, h) {
      Object.assign(element.style, {
        left: (x - crop.x) / crop.w * 100 + '%', top: (y - crop.y) / crop.h * 100 + '%',
        width: w / crop.w * 100 + '%', height: h / crop.h * 100 + '%'
      });
    }

    let lastIssue, frame, saveFailed = false;
    function render(message = '') {
      const face = session.face;
      const issue = session.issue;
      lastIssue = issue;
      const noSpace = issue === 'noHairSpace';
      board.inert = noSpace;
      hint.textContent = noSpace ? '' : drawing ? '머리카락 위쪽부터 턱 끝까지 드래그해 주세요.' :
        '부위를 끌거나 선택한 뒤 방향키로 옮기세요.';
      for (const marker of Object.values(markers)) marker.hidden = drawing;
      if (!drawing) {
        for (const z of face.zones) position(markers[z.part], z.x, z.y, z.rx * 2, z.ry * 2);
      }
      board.classList.toggle('invalid', !drawing && Boolean(issue));
      zoom.disabled = drawing || session.saving || Boolean(drag);
      redraw.disabled = zoom.disabled || noSpace;
      cancel.disabled = session.saving;
      apply.disabled = drawing || Boolean(issue) || session.saving || Boolean(drag);
      status.textContent = message || (session.saving ? '저장 중…' :
        noSpace ? '얼굴 위에 머리를 놓을 공간이 없어 이 이미지에는 보정을 적용할 수 없어요.' :
        drawing ? '' : issue === 'overlap' ? '겹친 부위를 떨어뜨려 주세요.' :
        issue === 'redraw' ? '머리를 놓을 공간이 부족해요. 다시 지정으로 얼굴 영역을 그려 주세요.' :
        issue === 'surface' ? '현재 이미지 효과로는 터치할 수 없어요. 효과가 끝난 뒤 적용해 주세요.' :
        issue === 'size' ? '표시 영역이 너무 커요. 다시 지정으로 더 작게 그려 주세요.' :
        issue === 'hair' ? '머리를 얼굴 위로 옮기고 이미지 가장자리에서 띄워 주세요.' :
        issue === 'cheek' ? '볼을 이미지 가장자리에서 안쪽으로 옮겨 주세요.' :
        issue ? '부위를 이미지 가장자리에서 띄워 주세요.' :
        saveFailed ? '저장하지 못했어요. 다시 적용해 주세요.' : '');
    }

    function close(result = null) {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      signal.removeEventListener('abort', abort);
      if (!result) session.cancel();
      dialog.close();
      host.remove();
      if (opener.isConnected) opener.focus({preventScroll: true});
      onClose(result);
    }
    // Subpixel translations and display density can change patch rounding
    // without a resize. Repaint only when the validation result changes.
    function checkPlacement() {
      if (closed) return;
      if (!drawing && !session.saving && lastIssue !== session.issue) render();
      frame = requestAnimationFrame(checkPlacement);
    }
    const abort = () => close();
    signal.addEventListener('abort', abort, {once: true});
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (!session.saving) close();
    });
    for (const type of ['click', 'pointerdown', 'pointerup', 'keydown', 'keyup']) {
      dialog.addEventListener(type, event => event.stopPropagation());
    }
    cancel.onclick = abort;
    zoom.onclick = () => {
      showImage(crop === whole ? session.face : null);
      render();
    };
    redraw.onclick = () => {
      showImage(null);
      drawing = true;
      render();
    };
    apply.onclick = async event => {
      if (!event.isTrusted || drawing || drag || session.saving) return;
      if (session.issue) return render();
      saveFailed = false;
      const pending = session.apply();
      render();
      try {
        const result = await pending;
        close(result);
      } catch {
        saveFailed = true;
        if (!closed) render();
      }
    };

    function point(event) {
      const rect = board.getBoundingClientRect();
      return {
        x: crop.x + Math.max(0, Math.min(crop.w, (event.clientX - rect.left) * crop.w / rect.width)),
        y: crop.y + Math.max(0, Math.min(crop.h, (event.clientY - rect.top) * crop.h / rect.height))
      };
    }
    board.onpointerdown = event => {
      if (!event.isTrusted || drag || session.saving || !event.isPrimary || event.button !== 0) return;
      const part = event.target.dataset.part;
      if (!drawing && !part) return;
      const start = point(event);
      const zone = session.face?.zones.find(z => z.part === part);
      drag = {id: event.pointerId, start, zone};
      board.setPointerCapture(drag.id);
      if (part) markers[part].focus({preventScroll: true});
      render();
    };
    board.onpointermove = event => {
      if (!event.isTrusted || event.pointerId !== drag?.id) return;
      const {start, zone} = drag;
      const end = point(event);
      if (zone) {
        move(zone, end.x - start.x, end.y - start.y);
        render();
      } else {
        box.hidden = false;
        position(box, Math.min(start.x, end.x), Math.min(start.y, end.y),
          Math.abs(end.x - start.x), Math.abs(end.y - start.y));
      }
    };
    board.onpointerup = event => {
      if (!event.isTrusted || event.pointerId !== drag?.id) return;
      const {start, zone} = drag;
      const end = point(event);
      drag = null;
      box.hidden = true;
      if (zone) {
        move(zone, end.x - start.x, end.y - start.y);
      } else {
        drawing = !session.draw(start, end);
        if (!drawing) showImage(session.face);
      }
      render(drawing ? '가로와 세로가 있는 영역을 그려 주세요.' : '');
      if (!zone && !drawing) markers.hair.focus({preventScroll: true});
    };
    board.onlostpointercapture = board.onpointercancel = event => {
      if (event.pointerId !== drag?.id) return;
      const {zone} = drag;
      if (zone) session.move(zone.part, zone);
      drag = null;
      box.hidden = true;
      render();
    };
    showImage(session.face);
    render();
    document.body.append(host);
    dialog.showModal();
    frame = requestAnimationFrame(checkPlacement);
  }

  globalThis.ZetaOfficialCalibrationView = Object.freeze({openCalibration});
})();
