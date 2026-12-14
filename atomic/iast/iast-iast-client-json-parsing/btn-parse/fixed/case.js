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
    const config = { name: typeof parsed.name === 'string' ? parsed.name : 'Parsed' };
    if (Object.getPrototypeOf(config).ptkMarker) throw new Error('Unexpected prototype change');
    output.textContent = config.name;
    evidence.textContent = 'Same JSON.parse used a field allow-list before configuration';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
