const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "document.querySelector('#output').dataset.ptkExecuted='true'"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    output.textContent = input.value;
    const objectUrl = URL.createObjectURL(new Blob(["document.querySelector('#output').dataset.ptkSafe='true'"], { type: 'application/javascript' }));
    const script = document.createElement('script');
    script.addEventListener('load', () => URL.revokeObjectURL(objectUrl), { once: true });
    script.src = objectUrl;
    document.head.appendChild(script);
    evidence.textContent = 'Same script.src received constant Blob code; input remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
