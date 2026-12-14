const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const response = await fetch('./payload.json').then((result) => result.json());
    const fragment = document.createRange().createContextualFragment('<p data-ptk-control="constant">Known safe markup</p>');
    output.appendChild(fragment.firstElementChild);
    output.appendChild(document.createTextNode(response.htmlFragment));
    evidence.textContent = 'Same appendChild sink received constant element; response remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
