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
        p{margin:6px 0 12px;color:#ddd9ec;word-break:keep-all;white-space:pre-line}
        section{position:relative;margin:auto;touch-action:none;user-select:none;
          overflow:clip;overflow-clip-margin:12px;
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
        section button[aria-pressed=true]{border-color:#ffe299;background:#ffcd5c38;z-index:1}
        section.invalid button{border-color:#ff978d}
        #sizes{margin:16px 0 0;padding:9px 12px;border:0;min-width:0;
          background:#ffffff0a;border-radius:12px;font-size:13px}
        #sizes div{display:flex;align-items:center;gap:4px;margin-bottom:5px}
        #sizes button{padding:5px 0;border-radius:8px;flex:1;white-space:nowrap}
        #sizes button[aria-pressed=true]{background:#ffe299;color:#251e12;font-weight:bold}
        #sizes #reset{background:none;color:#d4c6ff;flex:none;padding:5px 4px}
        #sizes label{display:grid;grid-template-columns:auto 1fr 4ch;gap:10px;align-items:center;
          color:#ddd9ec;line-height:26px}
        #sizes input{width:100%;min-width:0;accent-color:#c9bbff;cursor:pointer;margin:0}
        #sizes span{text-align:right;font-variant-numeric:tabular-nums;color:white}
        #boundary{position:absolute;left:0;right:0;height:20px;margin-top:-10px;
          cursor:ns-resize;color:#70f4dc;outline:none}
        #boundary::before{content:"";position:absolute;inset:9px 0 auto;border-top:2px dashed;
          filter:drop-shadow(0 1px 1px #14131d)}
        #boundary span{display:flex;align-items:center;gap:4px;position:absolute;z-index:2;
          left:4px;top:50%;transform:translateY(-50%);padding:3px 7px;border-radius:7px;
          background:#102b30;box-shadow:inset 0 0 0 1px currentColor;font:bold 12px/18px system-ui;
          white-space:nowrap}
        #boundary span::before{content:"↕";font-size:16px}
        #boundary:focus-visible span{outline:2px solid white;outline-offset:2px}
        #boundary:focus-visible::before{border-top-style:solid}
        aside{position:absolute;box-sizing:border-box;border:1px dashed white;background:#ae98ff30}
        output{display:block;min-height:21px;color:#ffb3ac;margin:8px 0}
        footer{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
        footer button:nth-child(2){margin-right:auto}
        footer button:last-child{background:#c9bbff;color:#211b35;font-weight:bold}
        button:disabled{opacity:.45;cursor:default}
        @media (max-height:750px){
          dialog{padding:10px}
          h2{font-size:15px}
          p{font:12px/16px system-ui;margin:2px 0 8px}
          #sizes{margin-top:12px;padding:5px 8px}
          #sizes div{margin-bottom:2px}
          output{margin:3px 0}
          footer{gap:4px}
          footer button{padding:6px 8px;font-size:13px}
        }
      </style>
      <dialog aria-labelledby="title" aria-describedby="hint" lang="ko">
        <h2 id="title">얼굴 위치 보정</h2>
        <p id="hint"></p>
        <section>
          <canvas aria-hidden="true"></canvas><aside hidden></aside>
          <div id="boundary" role="slider" tabindex="0" aria-label="얼굴 보호선"
            aria-orientation="vertical" aria-valuemin="0" hidden><span>보호선</span></div>
        </section>
        <fieldset id="sizes" aria-label="타원 크기" hidden>
          <div><button id="reset">원래 크기</button></div>
          <label>가로<input type="range" min="25" max="200"><span></span></label>
          <label>세로<input type="range" min="25" max="200"><span></span></label>
        </fieldset>
        <output role="status"></output>
        <footer><button>다시 지정</button><button>전체 보기</button><button>취소</button><button>적용</button></footer>
      </dialog>`;
    const dialog = root.querySelector('dialog');
    const board = root.querySelector('section');
    const box = root.querySelector('aside');
    const canvas = root.querySelector('canvas');
    const boundary = root.querySelector('#boundary');
    const sizes = root.querySelector('#sizes');
    const reset = root.querySelector('#reset');
    const [horizontal, vertical] = sizes.querySelectorAll('input');
    const status = root.querySelector('output');
    const hint = root.querySelector('p');
    const [redraw, zoom, cancel, apply] = root.querySelectorAll('footer button');
    const width = image.naturalWidth, height = image.naturalHeight;
    boundary.setAttribute('aria-valuemax', height);
    const whole = {x: 0, y: 0, w: width, h: height};
    let crop = whole;

    // Keep a stable crop while moving a marker. Full view allows larger corrections.
    function showImage(face) {
      crop = whole;
      if (face) {
        const min = axis => Math.min(axis === 'y' ? face.faceTop : Infinity,
          ...face.zones.map(z => z[axis] - z['r' + axis]));
        const max = axis => Math.max(axis === 'y' ? face.faceTop : -Infinity,
          ...face.zones.map(z => z[axis] + z['r' + axis]));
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
    boundary.onkeydown = event => {
      if (!event.isTrusted || drawing || drag || session.saving) return;
      const dy = arrows[event.key]?.[1];
      if (!dy) return;
      event.preventDefault();
      session.moveBoundary(session.face.faceTop + dy * (event.shiftKey ? 10 : 1));
      const y = session.face.faceTop;
      if (y < crop.y || y > crop.y + crop.h) showImage(null);
      render();
    };
    let originals = session.face?.zones;
    let selected = 'hair';
    const markers = {}, choices = {};
    for (const [part, label] of Object.entries(labels)) {
      const choice = document.createElement('button');
      choice.textContent = label;
      choice.setAttribute('aria-label', label + ' 크기');
      choice.onclick = () => select(part);
      choices[part] = choice;
      reset.before(choice);
      const button = document.createElement('button');
      button.setAttribute('aria-label', label);
      button.dataset.part = part;
      button.onfocus = () => select(part);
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

    function select(part) {
      if (drawing || session.saving || drag || selected === part) return;
      selected = part;
      render();
    }

    function syncSizes(face) {
      const original = originals.find(z => z.part === selected);
      const zone = face.zones.find(z => z.part === selected);
      sizes.disabled = session.saving || Boolean(drag);
      for (const part of Object.keys(labels)) {
        choices[part].setAttribute('aria-pressed', part === selected);
        markers[part].setAttribute('aria-pressed', part === selected);
      }
      function sync(input, name, radius, start, limit) {
        input.max = Math.min(200, Math.floor(limit / (2 * start) * 100));
        input.value = Math.round(radius / start * 100);
        input.setAttribute('aria-label', labels[selected] + ' ' + name);
        input.setAttribute('aria-valuetext', input.value + '%');
        input.nextElementSibling.textContent = input.value + '%';
      }
      sync(horizontal, '가로', zone.rx, original.rx, width);
      sync(vertical, '세로', zone.ry, original.ry, height);
      reset.disabled = zone.rx === original.rx && zone.ry === original.ry;
    }

    function resize(event) {
      if (!event.isTrusted || drawing || drag || session.saving) return;
      const {rx, ry} = originals.find(z => z.part === selected);
      const factor = input => event.target === reset ? 1 : input.valueAsNumber / 100;
      session.resize(selected, rx * factor(horizontal), ry * factor(vertical));
      keepVisible(selected);
      render();
    }
    horizontal.oninput = vertical.oninput = reset.onclick = resize;

    function move(zone, dx, dy) {
      session.move(zone.part, {x: zone.x + dx, y: zone.y + dy}, zone);
      keepVisible(zone.part);
    }

    function keepVisible(part) {
      if (drag || crop === whole) return;
      const next = session.face.zones.find(z => z.part === part);
      if (next.x - next.rx < crop.x || next.y - next.ry < crop.y ||
          next.x + next.rx > crop.x + crop.w || next.y + next.ry > crop.y + crop.h) {
        showImage(null);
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
      hint.textContent = drawing ? '머리카락 위쪽부터 턱 끝까지 드래그해 주세요.' :
        '타원과 보호선을 끌거나 방향키로 옮기세요.\n타원을 고르고 아래에서 크기를 조절하세요.';
      boundary.hidden = drawing;
      sizes.hidden = drawing;
      for (const marker of Object.values(markers)) marker.hidden = drawing;
      if (!drawing) {
        syncSizes(face);
        boundary.style.top = (face.faceTop - crop.y) / crop.h * 100 + '%';
        boundary.setAttribute('aria-valuenow', face.faceTop);
        boundary.setAttribute('aria-valuetext', '이미지 위에서 ' + Math.round(face.faceTop) + '픽셀');
        for (const z of face.zones) position(markers[z.part], z.x, z.y, z.rx * 2, z.ry * 2);
      }
      board.classList.toggle('invalid', !drawing && Boolean(issue));
      zoom.disabled = drawing || session.saving || Boolean(drag);
      redraw.disabled = zoom.disabled;
      cancel.disabled = session.saving;
      apply.disabled = drawing || Boolean(issue) || session.saving || Boolean(drag);
      status.textContent = message || (session.saving ? '저장 중…' :
        drawing ? '' : issue === 'overlap' ? '겹친 타원을 줄이거나 떨어뜨려 주세요.' :
        issue === 'noHairSpace' || issue === 'redraw' ? '머리를 줄이거나 보호선을 내려 보세요. 다시 지정할 수도 있어요.' :
        issue === 'surface' ? '현재 이미지 효과로는 터치할 수 없어요. 효과가 끝난 뒤 적용해 주세요.' :
        issue === 'size' ? '타원 크기를 더 작게 맞춰 주세요.' :
        issue === 'hair' && face.zones[0].y + face.zones[0].ry >= face.faceTop ?
          '보호선을 머리 타원 아래로 조금 더 내려 주세요.' :
        issue === 'hair' ? '머리 타원과 보호선, 이미지 가장자리 사이에 여백을 두세요.' :
        issue === 'cheek' ? '볼을 이미지 가장자리에서 안쪽으로 옮겨 주세요.' :
        issue ? '타원을 줄이거나 이미지 가장자리에서 띄워 주세요.' :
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
      const onBoundary = !drawing && boundary.contains(event.target);
      if (!drawing && !part && !onBoundary) return;
      const start = point(event);
      const face = session.face;
      const zone = face?.zones.find(z => z.part === part);
      drag = {id: event.pointerId, start, zone, boundaryY: onBoundary ? face.faceTop : null};
      board.setPointerCapture(drag.id);
      if (onBoundary) boundary.focus({preventScroll: true});
      if (part) {
        selected = part;
        markers[part].focus({preventScroll: true});
      }
      render();
    };
    function dragBoundary(y, dy) {
      session.moveBoundary(Math.max(crop.y, Math.min(crop.y + crop.h, y + dy)));
    }
    board.onpointermove = event => {
      if (!event.isTrusted || event.pointerId !== drag?.id) return;
      const {start, zone, boundaryY} = drag;
      const end = point(event);
      if (boundaryY !== null) {
        dragBoundary(boundaryY, end.y - start.y);
        render();
      } else if (zone) {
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
      const {start, zone, boundaryY} = drag;
      const end = point(event);
      drag = null;
      box.hidden = true;
      if (boundaryY !== null) {
        dragBoundary(boundaryY, end.y - start.y);
      } else if (zone) {
        move(zone, end.x - start.x, end.y - start.y);
      } else {
        drawing = !session.draw(start, end);
        if (!drawing) {
          originals = session.face.zones;
          selected = 'hair';
          showImage(session.face);
        }
      }
      render(drawing ? '가로와 세로가 있는 영역을 그려 주세요.' : '');
      if (!zone && boundaryY === null && !drawing) markers.hair.focus({preventScroll: true});
    };
    board.onlostpointercapture = board.onpointercancel = event => {
      if (event.pointerId !== drag?.id) return;
      const {zone, boundaryY} = drag;
      if (boundaryY !== null) session.moveBoundary(boundaryY);
      if (zone) move(zone, 0, 0);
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
