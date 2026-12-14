const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('destination') || input.value;
    const form = document.querySelector('#case-form');
    form.method = 'post';
    form.action = selected;
    document.querySelector('#case-submit').formAction = selected;
    output.textContent = selected;
    form.requestSubmit(document.querySelector('#case-submit'));
    evidence.textContent = 'Query-selected form target was submitted';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
