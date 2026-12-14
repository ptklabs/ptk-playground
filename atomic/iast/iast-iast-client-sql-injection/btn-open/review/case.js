const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-atomic-selected"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    if (typeof openDatabase !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Web SQL is unavailable in this browser'; return; }
    const selected = new URLSearchParams(location.search).get('value') || input.value;
    const database = openDatabase(selected, '1.0', 'PTK atomic fixture', 1048576);
    output.textContent = database.version;
    evidence.textContent = 'Selected value chose the Web SQL database namespace';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
