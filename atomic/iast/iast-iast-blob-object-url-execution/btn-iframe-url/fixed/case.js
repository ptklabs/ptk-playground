const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<img data-ptk-evidence=\"blob\" src=\"data:image/png,invalid\" onerror=\"parent.document.querySelector('#output').dataset.ptkExecuted='true'\">"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    output.textContent = input.value;
    const objectUrl = URL.createObjectURL(new Blob(['<p data-ptk-control="constant">Known safe markup</p>'], { type: 'text/html' }));
    const frame = document.querySelector('#preview');
    frame.addEventListener('load', () => URL.revokeObjectURL(objectUrl), { once: true });
    frame.src = objectUrl;
    evidence.textContent = 'Same iframe.src received constant Blob HTML; input remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
