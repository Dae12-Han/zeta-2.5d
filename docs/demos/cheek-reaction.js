(() => {
  'use strict';

  const profiles = [
    {name: '현재', follow: 35, limit: 4, duration: 250},
    {name: '자연스러움', follow: 65, limit: 8, duration: 250, poke: .035, bounce: 1.3},
    {name: '말랑말랑함', follow: 85, limit: 12, duration: 320, poke: .065, bounce: 1.8}
  ];
  const status = document.querySelector('#status');
  const slow = document.querySelector('#slow');
  const template = document.querySelector('template');
  const panels = document.querySelector('.panels');
  const side = part => part === 'left' ? '왼쪽 볼' : '오른쪽 볼';
  function report(text) {
    if (status.textContent !== text) status.textContent = text;
  }

  // The sample's cheek contours are asymmetric. Only the painted region moves
  // toward the outline. All three sessions keep the same hit ellipse.
  function contour(zone) {
    const w = zone.faceWidth;
    const left = zone.part === 'left';
    return {...zone, x: zone.x + (left ? -.14 : .085) * w,
      y: zone.y + (left ? .107 : .06) * w, rx: .30 * w, ry: .20 * w};
  }

  function motion(profile) {
    if (!profile.poke) return {pose: ZetaOfficialCheek.pose, recover: ZetaOfficialCheek.recover};
    return {
      pose({zone, dx, dy, action}, carry) {
        const poke = action === 'M9';
        const inward = zone.part === 'left' ? 1 : -1;
        const x = (carry?.x ?? 0) + (poke ? inward * zone.faceWidth * profile.poke : dx * profile.follow / 100);
        const y = (carry?.y ?? 0) + (poke ? 0 : dy * profile.follow / 100);
        const length = Math.hypot(x, y);
        const scale = length ? Math.min(1, zone.faceWidth * profile.limit / 100 / length) : 1;
        return {x: x * scale, y: y * scale, pinch: poke ? .16 : 0};
      },
      falloff(x, y) {
        const r = Math.min(1, Math.hypot(x, y));
        return (1 - r) ** 2 * (1 + 2 * r);
      },
      recover({x, y, pinch}, action, elapsed) {
        const t = elapsed / (action === 'M9' ? 130 : profile.duration - 20);
        if (t >= 1) return null;
        const decay = (1 - t) ** 2;
        const spring = Math.cos(t * Math.PI * profile.bounce * 1.6) * decay;
        return {x: x * spring, y: y * spring, pinch: pinch * decay};
      }
    };
  }

  function createPanel(profile, index) {
    const panel = template.content.firstElementChild.cloneNode(true);
    panel.querySelector('h2 span').textContent = '0' + (index + 1);
    panel.querySelector('h2').append(profile.name);
    const values = [profile.follow + '%', profile.limit + '%', profile.duration + ' ms'];
    panel.querySelectorAll('dd').forEach((item, i) => item.textContent = values[i]);
    panels.append(panel);
    const stage = panel.querySelector('.portrait'), image = stage.querySelector('img');
    const markers = stage.querySelectorAll('i');
    const model = motion(profile);
    const view = ZetaOfficialCheekView.createCheekView({
      ...model,
      recover: (offset, action, ms) => model.recover(offset, action, ms / speed)
    });
    const session = ZetaOfficialCheek.createCheekSession({
      ...view,
      prepare(frame) {
        const zone = profile.poke ? contour(frame.zone) : frame.zone;
        stage.classList.add('active');
        return view.prepare({...frame, zone});
      },
      reset(id) {
        view.reset(id);
        stage.classList.remove('active');
      },
      begin({zone}) {
        return {
          image, valid: () => true,
          watchView: () => ({valid: () => true, dispose() {}}),
          cancel() { report('조작 취소'); },
          commit(action) { report(side(zone.part) + (action === 'M9' ? ' · 찌르기' : ' · 당기기')); }
        };
      }
    });
    const token = Symbol();
    const targets = {};
    function layout(s) {
      // Fixed reference coordinates from the bundled base.webp test scene.
      const left = Math.round(stage.clientWidth / 2 - 462.4 * s);
      const top = Math.round(stage.clientHeight * .52 - 241 * s);
      Object.assign(image.style, {width: Math.round(1800 * s) + 'px', height: Math.round(1680 * s) + 'px',
        left: left + 'px', top: top + 'px'});
      const rect = image.getBoundingClientRect();
      const ratio = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
      const width = image.naturalWidth * ratio, height = image.naturalHeight * ratio;
      const source = {x: rect.left, y: rect.top + (rect.height - height) / 2, width, height};
      for (const [i, part, u, v] of [[0, 'left', 428.42, 241.89], [1, 'right', 496.45, 240.03]]) {
        const x = u * s, y = v * s, rx = 17 * s, ry = 16 * s;
        Object.assign(markers[i].style, {width: rx * 2 + 'px', height: ry * 2 + 'px',
          left: left + x - rx + 'px', top: top + y - ry + 'px'});
        targets[part] = {token, zone: {x: rect.left + x, y: rect.top + y, part, rx, ry, faceWidth: 130 * s, source}};
      }
    }
    return {stage, image, session, targets, layout};
  }

  const samples = profiles.map(createPanel);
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
    const {clientWidth, clientHeight} = samples[0].stage;
    const scale = Math.min(clientWidth / 210, clientHeight / 190);
    for (const sample of samples) sample.layout(scale);
  }
  async function start() {
    await Promise.all(samples.map(s => s.image.decode()));
    layout();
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
      button.disabled = false;
      button.onclick = () => play(id === 'pull');
    }
    status.textContent = '조작 대기';
  }
  start().catch(() => { status.textContent = '샘플을 불러오지 못했어요. 저장소의 폴더 구조를 확인해 주세요.'; });
})();
