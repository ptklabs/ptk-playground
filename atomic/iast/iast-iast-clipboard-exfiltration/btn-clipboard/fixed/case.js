const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    output.textContent = input.value;
    evidence.textContent = 'Untrusted value kept as data; executable, navigation and request boundaries use constants';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = error.name === 'NotAllowedError' ? 'permission-required' : 'boundary'
    evidence.textContent = error.name === 'NotAllowedError' ? 'Clipboard permission is required in a focused secure tab' : 'Operation failed: ' + error.name
  }
})
