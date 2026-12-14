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
    anchor.id = 'ptkConfiguredDestination';
    anchor.href = destination;
    anchor.textContent = 'Named destination';
    output.appendChild(anchor);
    if (window.ptkConfiguredDestination !== anchor) throw new Error('Named property was not resolved');
    document.querySelector('#case-link').href = window.ptkConfiguredDestination.href;
    evidence.textContent = 'Named property changed the destination of a later link';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
