const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "{\"name\":\"PTK runtime evidence\",\"__proto__\":{\"ptkMarker\":\"selected\"}}"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('value') || input.value;
    const parsed = JSON.parse(selected);
    const config = Object.assign({}, parsed);
    if (Object.getPrototypeOf(config).ptkMarker !== 'selected') throw new Error('Prototype change was not observed');
    output.textContent = config.name;
    output.dataset.ptkExecuted = 'true';
    evidence.textContent = 'Parsed object changed the configuration prototype';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
