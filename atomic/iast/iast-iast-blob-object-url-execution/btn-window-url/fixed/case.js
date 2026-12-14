const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<script>opener.document.querySelector('#output').dataset.ptkExecuted='true'</script>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    output.textContent = input.value;
    const objectUrl = URL.createObjectURL(new Blob(["<script>opener.document.querySelector('#output').dataset.ptkSafe='true'</script>"], { type: 'text/html' }));
    const opened = window.open(objectUrl, '_blank');
    if (!opened) throw new Error('Popup blocked');
    evidence.textContent = 'Same window.open received constant Blob HTML; input remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
