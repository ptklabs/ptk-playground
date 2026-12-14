const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    if (new URLSearchParams(location.search).get('mode') === 'cross-origin') { const selected = new URLSearchParams(location.search).get('secret') || input.value;
    localStorage.setItem('ptkAtomicSocketSession', selected);
    const outgoing = localStorage.getItem('ptkAtomicSocketSession');
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) { evidence.dataset.state = 'unsupported'; evidence.textContent = 'This local cross-origin pair needs localhost or 127.0.0.1 hosting'; return; }
    const socketUrl = new URL('/passive/realtime/ws', location.href);
    socketUrl.hostname = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
    socketUrl.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(socketUrl);
    try {
      await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('Cross-origin WebSocket did not open')), 3000); socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true }); socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Cross-origin WebSocket failed')); }, { once: true }); });
      socket.send(outgoing);
      await new Promise(resolve => setTimeout(resolve, 80));
      output.textContent = outgoing;
      output.dataset.ptkSocketOrigin = socketUrl.origin;
      evidence.textContent = 'Selected value was sent as a WebSocket frame to the other origin';
    } finally { socket.close(); } } else { const socketUrl = new URL('/passive/realtime/ws', location.href);
    socketUrl.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(socketUrl);
    socket.addEventListener('open', () => { socket.send(input.value); socket.close(); });
    evidence.textContent = 'Value queued for WebSocket'; }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
