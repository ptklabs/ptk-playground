const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "<img data-ptk-evidence=\"runtime\" src=\"data:image/png,invalid\" onerror=\"document.querySelector('#output').dataset.ptkExecuted='true'\">"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const mime = document.querySelector('#parser-mime')?.value || 'text/html';
    const cleanMarkup = mime === 'image/svg+xml' ? '<svg><text>Known safe markup</text></svg>' : '<p data-ptk-control="constant">Known safe markup</p>';
    const parsed = new DOMParser().parseFromString(cleanMarkup, mime);
    output.replaceChildren(document.importNode(parsed.documentElement, true));
    output.appendChild(document.createTextNode(input.value));
    evidence.textContent = 'Same DOMParser and live insertion received constant markup; input remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
