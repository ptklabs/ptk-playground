const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('value') || input.value;
    const database = await new Promise((resolve, reject) => { const request = indexedDB.open('ptk-atomic-persistent', 1); request.onupgradeneeded = () => request.result.createObjectStore('values'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      await new Promise((resolve, reject) => { const tx = database.transaction('values', 'readwrite'); tx.objectStore('values').put('fixture-ready', 'session'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    } finally { database.close(); }
    output.textContent = selected;
    evidence.textContent = 'IndexedDB received constant public data';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
