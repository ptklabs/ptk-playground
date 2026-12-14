const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk_demo_session_token_from_storage"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    localStorage.setItem('ptkAtomicSessionForRequest', input.value);
    const stored = localStorage.getItem('ptkAtomicSessionForRequest');
    const requestUrl = new URL(location.pathname + '?session=' + encodeURIComponent(stored), location.href).href;
    await new Promise((resolve, reject) => { const request = new XMLHttpRequest(); request.open('GET', requestUrl); request.onload = () => request.status === 200 ? resolve() : reject(new Error('XHR request failed')); request.onerror = () => reject(new Error('XHR request failed')); request.send(); });
    output.textContent = stored;
    evidence.textContent = 'Stored demo session token reached a same-origin XHR URL';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
