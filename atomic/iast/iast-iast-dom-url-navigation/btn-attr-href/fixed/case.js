const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "test"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const params = new URLSearchParams(location.search);
    localStorage.setItem('ptkAtomicEqualLink', input.value);
    const selected = params.get('selected') === 'storage' ? localStorage.getItem('ptkAtomicEqualLink') : (params.get('q') ?? input.value);
    document.querySelector('#case-link').setAttribute('href', 'test');
    output.textContent = selected;
    evidence.textContent = 'Same href sink received a constant destination';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
