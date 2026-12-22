(() => {
  'use strict';

  const profiles = [
    {id: '01', name: '기존', follow: 35, limit: 4, duration: 250, poke: 0, bounce: 1, blend: 0},
    {id: '1.5', name: '기본', ...ZetaOfficialCheek.defaultProfile},
    {id: '02', name: '자연스러움', follow: 65, limit: 8, duration: 250, poke: .035, bounce: 1.3, blend: 1},
    {id: '03', name: '말랑말랑함', follow: 85, limit: 12, duration: 320, poke: .065, bounce: 1.8, blend: 1}
  ];
  const character = document.querySelector('#character');
  const comparison = document.querySelector('#comparison');
  const status = document.querySelector('#status');
  const slow = document.querySelector('#slow');
  const template = document.querySelector('template');
  const panels = document.querySelector('.panels');
  const side = part => part === 'left' ? '왼쪽 볼' : '오른쪽 볼';
  function report(text) {
    if (status.textContent !== text) status.textContent = text;
  }

  function createPanel(profile) {
    const panel = document.importNode(template.content.firstElementChild, true);
    panel.dataset.id = profile.id;
    panel.querySelector('h2 span').textContent = profile.id;
    panel.querySelector('h2').append(profile.name);
    const values = [profile.follow + '%', profile.limit + '%', profile.duration + ' ms'];
    panel.querySelectorAll('dd').forEach((item, i) => item.textContent = values[i]);
    const stage = panel.querySelector('.portrait'), image = stage.querySelector('img');
    const markers = stage.querySelectorAll('i');
    const token = Symbol();
    const view = ZetaOfficialCheekView.createCheekView({
      profile, timeScale: () => 1 / speed,
      openSurface: frame => frame.token === token && image.isConnected
        ? ZetaOfficialTouchSurface.openSurface({image, zone: frame.zone}) : null
    });
    const session = ZetaOfficialCheek.createCheekSession({
      ...view,
      prepare(frame) {
        stage.classList.add('active');
        return view.prepare(frame);
      },
      reset(id) {
        view.reset(id);
        stage.classList.remove('active');
      },
      begin({zone, token: selected}) {
        if (selected !== token || !image.isConnected) return null;
        return {
          valid: () => image.isConnected,
          watchView: () => ({valid: () => true, dispose() {}}),
          cancel() { report('조작 취소'); },
          commit(action) { report(side(zone.part) + (action === 'M9' ? ' · 찌르기' : ' · 당기기')); }
        };
      }
    });
    const targets = {};
    function layout(face, scale) {
      const [, a, b] = face.zones;
      const left = Math.round(stage.clientWidth / 2 - (a.x + b.x) / 2 * scale);
      const top = Math.round(stage.clientHeight * .52 - (a.y + b.y) / 2 * scale);
      Object.assign(image.style, {width: Math.round(face.width * scale) + 'px',
        height: Math.round(face.height * scale) + 'px', left: left + 'px', top: top + 'px'});
      const {left: rectLeft, top: rectTop, width, height} = image.getBoundingClientRect();
      const zones = ZetaOfficialHoverPolicy.project(face, {left: rectLeft, top: rectTop, width, height},
        getComputedStyle(image).objectPosition);
      zones.slice(1).forEach((zone, i) => {
        const {x, y, rx, ry} = zone;
        Object.assign(markers[i].style, {width: rx * 2 + 'px', height: ry * 2 + 'px',
          left: left + x - rectLeft - rx + 'px', top: top + y - rectTop - ry + 'px'});
        targets[zone.part] = {token, zone};
      });
    }
    return {panel, stage, image, session, targets, layout};
  }

  const [base, mid, natural, soft] = profiles.map(createPanel);
  let samples = [], face;
  let source, press, animation, speed = 1;
  function pick(x, y) {
    for (const sample of samples) {
      for (const target of Object.values(sample.targets)) {
        const z = target.zone;
        if (((x - z.x) / z.rx) ** 2 + ((y - z.y) / z.ry) ** 2 <= 1) return target;
      }
    }
    return null;
  }

  // Translate the very same pointer samples into each portrait's coordinates.
  function local({x, y, id}, target) {
    return {id, x: x - source.zone.x + target.zone.x, y: y - source.zone.y + target.zone.y};
  }
  function cancel() {
    cancelAnimationFrame(animation);
    source = null;
    for (const sample of samples) sample.session.cancel();
  }
  const controls = {
    cancel,
    down(point, target, release) {
      if (!target) return false;
      if (source) cancel();
      source = target;
      press = {...point};
      speed = slow.checked ? 3 : 1;
      for (const sample of samples) {
        const t = sample.targets[target.zone.part];
        if (!sample.session.down(local(point, t), t, release)) {
          cancel();
          status.textContent = '화면을 다시 열어 주세요';
          return false;
        }
      }
      status.textContent = side(target.zone.part) + ' · 누르는 중';
      return true;
    },
    move(point, history = []) {
      if (!source) return;
      const distance = Math.hypot(point.x - press.x, point.y - press.y);
      if (distance >= 6) report(side(source.zone.part) + ' · 당기는 중');
      for (const sample of samples) {
        const t = sample.targets[source.zone.part];
        sample.session.move(local(point, t), history.map(p => local(p, t)));
      }
    },
    up(point, target) {
      if (!source) return;
      for (const sample of samples) {
        const t = sample.targets[source.zone.part];
        sample.session.up(local(point, t), target === source ? t : null);
      }
      source = null;
    }
  };

  function play(pull) {
    cancel();
    const target = samples[0].targets.right;
    const {x, y, rx} = target.zone;
    const point = {x: x + (pull ? -.32 * rx : 0), y, id: -1};
    if (!controls.down(point, target)) return;
    const start = performance.now();
    function advance(time) {
      const elapsed = (time - start) / speed;
      if (pull) {
        const t = Math.max(0, Math.min(1, elapsed / 370));
        point.x = x + rx * (-.32 + 1.22 * t * t * (3 - 2 * t));
        controls.move(point);
      }
      if (elapsed >= (pull ? 1000 : 100)) controls.up(point, target);
      else animation = requestAnimationFrame(advance);
    }
    animation = requestAnimationFrame(advance);
  }

  function layout() {
    cancel();
    if (!samples.length) return;
    const {clientWidth, clientHeight} = samples[0].stage;
    const scale = Math.min(clientWidth / 1.62, clientHeight / 1.46) / face.faceWidth;
    for (const sample of samples) sample.layout(face, scale);
  }
  function selectComparison() {
    cancel();
    samples = comparison.value === 'mid' ? [base, mid, natural] : [base, natural, soft];
    panels.replaceChildren(...samples.map(s => s.panel));
    layout();
    report('조작 대기');
  }
  async function selectCharacter() {
    cancel();
    samples = [];
    face = window.cheekFaces[character.value];
    character.disabled = comparison.disabled = true;
    const buttons = document.querySelectorAll('button');
    buttons.forEach(button => button.disabled = true);
    try {
      await Promise.all([base, mid, natural, soft].map(({image}) => {
        image.src = face.path;
        return image.decode();
      }));
      selectComparison();
      comparison.disabled = false;
      buttons.forEach(button => button.disabled = false);
    } catch {
      report('샘플을 불러오지 못했어요. 저장소의 폴더 구조를 확인해 주세요.');
    } finally {
      character.disabled = false;
    }
  }
  function start() {
    comparison.onchange = selectComparison;
    character.onchange = selectCharacter;
    window.addEventListener('scroll', layout, {passive: true});
    window.addEventListener('resize', layout);
    ZetaOfficialCheekPointer.mount({pick, session: controls, signal: new AbortController().signal});
    // The installed adapter owns mouse gestures. Touch support is local to this demo.
    let touch;
    const point = e => ({id: e.pointerId, x: e.clientX, y: e.clientY});
    panels.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.pointerType !== 'touch' || touch != null) return;
      const target = pick(e.clientX, e.clientY);
      if (!target || !controls.down(point(e), target)) return;
      touch = e.pointerId;
      panels.setPointerCapture(touch);
    });
    panels.addEventListener('pointerup', e => {
      if (touch !== e.pointerId) return;
      touch = null;
      controls.up(point(e), pick(e.clientX, e.clientY));
    });
    panels.addEventListener('lostpointercapture', e => {
      if (touch === e.pointerId) {
        touch = null;
        cancel();
      }
    });
    document.addEventListener('pointermove', e => {
      if (e.pointerId === touch) controls.move(point(e));
      const hit = pick(e.clientX, e.clientY);
      for (const {stage} of samples) stage.style.cursor = hit ? 'grab' : '';
    });
    for (const id of ['poke', 'pull']) {
      const button = document.getElementById(id);
      button.onclick = () => play(id === 'pull');
    }
    selectCharacter();
  }
  start();
})();
