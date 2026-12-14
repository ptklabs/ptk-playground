const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "<img data-ptk-evidence=\"runtime\" src=\"data:image/png,invalid\" onerror=\"parent.document.querySelector('#output').dataset.ptkExecuted='true'\">"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const target = document.querySelector('#preview').contentWindow.document;
    target.open();
    target.write('<p data-ptk-control="constant">Known safe markup</p>');
    target.close();
    output.textContent = input.value;
    evidence.textContent = 'Same document.write sink received constant markup; input remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
