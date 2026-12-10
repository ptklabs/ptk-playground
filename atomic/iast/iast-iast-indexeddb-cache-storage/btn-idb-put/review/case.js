const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const request = indexedDB.open('ptk-atomic', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('values');
    request.onsuccess = () => { const tx = request.result.transaction('values', 'readwrite'); tx.objectStore('values').put(input.value, 'value'); evidence.textContent = 'Value stored in IndexedDB'; };
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
