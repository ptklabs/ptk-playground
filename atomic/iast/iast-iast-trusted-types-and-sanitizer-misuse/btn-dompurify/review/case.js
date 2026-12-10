const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\" onclick=\"document.querySelector('#output').dataset.ptkSanitizerExecuted='true'\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    output.innerHTML = DOMPurify.sanitize(input.value, { ADD_ATTR: ['onclick'], ALLOW_UNKNOWN_PROTOCOLS: true });
    evidence.textContent = 'Permissive sanitizer result reached HTML sink';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
