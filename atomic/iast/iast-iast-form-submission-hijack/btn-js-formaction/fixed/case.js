const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "document.querySelector('#output').textContent='PTK runtime evidence'"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('value') || input.value;
    const form = document.querySelector('#case-form');
    form.method = 'post';
    const target = new URL('./?fixture=safe', location.href).href;
    document.querySelector('#case-submit').formAction = target;
    output.textContent = selected;
    form.requestSubmit(document.querySelector('#case-submit'));
    evidence.textContent = 'Same form target setter and submit API used a constant local URL';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
