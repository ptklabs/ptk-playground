const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const response = await fetch('./payload.json').then((result) => result.json());
    const parsed = new DOMParser().parseFromString('<p data-ptk-control="constant">Known safe markup</p>', 'text/html');
    output.replaceChildren(document.importNode(parsed.body.firstElementChild, true));
    output.appendChild(document.createTextNode(response.html));
    evidence.textContent = 'Same DOMParser received constant markup; response remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
