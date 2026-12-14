const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "<strong data-ptk-evidence=\"runtime\" onclick=\"document.querySelector('#output').dataset.ptkSanitizerExecuted='true'\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('value') ?? input.value;
    output.innerHTML = DOMPurify.sanitize(selected, { ADD_ATTR: ['onclick'], ALLOW_UNKNOWN_PROTOCOLS: true });
    evidence.textContent = 'Permissive sanitizer result reached HTML sink';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
