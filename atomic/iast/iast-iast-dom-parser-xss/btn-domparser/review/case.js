const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "<img data-ptk-evidence=\"runtime\" src=\"data:image/png,invalid\" onerror=\"document.querySelector('#output').dataset.ptkExecuted='true'\">"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const mime = document.querySelector('#parser-mime')?.value || 'text/html';
    const parsed = new DOMParser().parseFromString(input.value, mime);
    output.replaceChildren(document.importNode(parsed.documentElement, true));
    evidence.textContent = 'DOMParser result appended for ' + mime;
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
