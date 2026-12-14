const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const secret = new URLSearchParams(location.search).get('secret') || input.value;
    await navigator.clipboard.writeText(secret);
    output.textContent = secret;
    evidence.textContent = 'Selected synthetic secret reached the clipboard';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = error.name === 'NotAllowedError' ? 'permission-required' : 'boundary'
    evidence.textContent = error.name === 'NotAllowedError' ? 'Clipboard permission is required in a focused secure tab' : 'Operation failed: ' + error.name
  }
})
