const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('value') || input.value;
    const cache = await caches.open('ptk-atomic-persistent');
    const selectedUrl = new URL('./?session=' + encodeURIComponent(selected), location.href).href;
    await cache.put('./atomic-value', new Response(selectedUrl));
    const stored = await cache.match('./atomic-value');
    const storedUrl = await stored.text();
    const requestUrl = new URL('./?fixture=safe', location.href).href;
    if (new URLSearchParams(location.search).get('transport') === 'xhr') {
      await new Promise((resolve, reject) => { const request = new XMLHttpRequest(); request.onload = () => request.status === 200 ? resolve() : reject(new Error('Stored URL XHR failed')); request.onerror = () => reject(new Error('Stored URL XHR network error')); request.open('GET', requestUrl); request.send(); });
    } else {
      const response = await fetch(requestUrl);
      if (!response.ok) throw new Error('Stored URL request failed');
    }
    output.textContent = storedUrl;
    evidence.textContent = 'Cached URL was kept as data while a constant request target was used';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
