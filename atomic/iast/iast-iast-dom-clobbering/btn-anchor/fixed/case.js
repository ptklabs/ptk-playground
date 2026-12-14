const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("destination") || "https://example.invalid/fixture-destination"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const destination = new URLSearchParams(location.search).get('destination') ?? input.value;
    const anchor = document.createElement('a');
    anchor.id = 'ptkDisplayedDestination';
    anchor.href = '#output';
    anchor.textContent = destination;
    output.appendChild(anchor);
    if (window.ptkConfiguredDestination) throw new Error('Risky named property remains');
    document.querySelector('#case-link').href = '#output';
    evidence.textContent = 'Same anchor creation kept the destination as text; later link uses a constant URL';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
