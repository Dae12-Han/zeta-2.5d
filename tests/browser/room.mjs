// Only the host DOM and server reply are simulated. Extension scripts run unmodified.
const messages = document.querySelector('#messages');
const input = document.querySelector('textarea');
const send = document.querySelector('[aria-label="Send"]');
const avatar = 'https://image.zeta-ai.io/profile-image/ci-character.webp';
let index = 0;

function row(key) {
  const node = document.createElement('div');
  node.dataset.index = String(index++);
  node.dataset.key = key;
  messages.append(node);
  return node;
}

function message(key, text, {user = false, illustration = false} = {}) {
  const node = row(key);
  const button = document.createElement('button');
  const photo = document.createElement('img');
  photo.src = avatar;
  photo.alt = user ? '나' : '테스트 캐릭터';
  button.append(photo);
  const bubble = document.createElement('div');
  bubble.className = user ? 'chat bg-bubble-user' : 'chat';
  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  bubble.append(paragraph);
  if (illustration) {
    const imageButton = document.createElement('button');
    imageButton.setAttribute('aria-label', 'View image');
    const image = document.createElement('img');
    image.src = 'https://image.zeta-ai.io/plot-intro-image/ci-illustration.png';
    image.alt = '답변 속 삽화';
    imageButton.append(image);
    bubble.append(imageButton);
    const next = document.createElement('p');
    next.textContent = '삽화 다음에도 이야기가 이어져.';
    bubble.append(next);
  }
  node.append(button, bubble);
}

row('first-guide').textContent = '자동 검사 시작';
const opening = row('message-opening');
const backdrop = document.createElement('img');
backdrop.src = 'https://image.zeta-ai.io/plot-intro-image/ci-backdrop.png';
backdrop.alt = '대화방 배경';
const backdropButton = document.createElement('button');
backdropButton.setAttribute('aria-label', 'View image');
backdropButton.append(backdrop);
opening.append(backdropButton);
row('player-character-divider');
message('message-initial', '같이 한 장면 더 읽어 볼까?', {illustration: true});
input.addEventListener('input', () => {send.disabled = !input.value.trim();});
send.addEventListener('click', () => {
  if (send.disabled) return;
  const count = Number(document.querySelector('#sent-count').textContent) + 1;
  message('message-user-' + count, input.value, {user: true});
  input.value = '';
  send.disabled = true;
  document.querySelector('#sent-count').textContent = String(count);
  // Saved reply appears asynchronously, as it does after a native send.
  setTimeout(() => message('message-reply-' + count, '네 답장 잘 받았어. 다음 장면이야.'), 150);
});
document.querySelector('#hide-opening').addEventListener('click', () => {
  messages.querySelector('[data-key="first-guide"]')?.remove();
  opening.remove();
  messages.querySelector('[data-key="player-character-divider"]')?.remove();
});
