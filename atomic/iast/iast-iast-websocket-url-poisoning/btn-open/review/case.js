const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    if (new URLSearchParams(location.search).get('mode') === 'external') { const selected = new URLSearchParams(location.search).get('url') || input.value;
    const socketUrl = new URL('wss://example.invalid/ptk-websocket-fixture?selected=' + encodeURIComponent(selected));
    const socket = new WebSocket(socketUrl);
    socket.addEventListener('error', () => socket.close(), { once: true });
    output.textContent = selected;
    evidence.textContent = 'Query-selected external WebSocket URL reached the constructor'; } else { const socketUrl = new URL('/passive/realtime/ws?value=' + encodeURIComponent(input.value), location.href);
    socketUrl.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(socketUrl);
    socket.addEventListener('open', () => { socket.send(input.value); socket.close(); });
    evidence.textContent = 'Value reached WebSocket'; }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
