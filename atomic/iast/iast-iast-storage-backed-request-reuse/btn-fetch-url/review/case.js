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
    const response = await fetch(requestUrl);
    if (!response.ok) throw new Error('Fetch request failed');
    output.textContent = stored;
    evidence.textContent = 'Stored demo session token reached a same-origin fetch URL';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
