const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "document.querySelector('#output').textContent='PTK runtime evidence'"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('value') || input.value;
    const database = await new Promise((resolve, reject) => { const request = indexedDB.open('ptk-atomic-persistent', 1); request.onupgradeneeded = () => request.result.createObjectStore('values'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      await new Promise((resolve, reject) => { const tx = database.transaction('values', 'readwrite'); tx.objectStore('values').put(selected, 'session'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
      const stored = await new Promise((resolve, reject) => { const tx = database.transaction('values'); const request = tx.objectStore('values').get('session'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      eval("document.querySelector('#output').dataset.ptkSafe='true'");
    } finally { database.close(); }
    output.textContent = selected;
    evidence.textContent = 'IndexedDB value was read before constant code execution';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
