const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "document.querySelector('#output').dataset.ptkExecuted='true'"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    output.setAttribute('onclick', "this.dataset.ptkSafe='true'");
    output.click();
    output.textContent = input.value;
    evidence.textContent = 'Same inline handler sink received constant code; input remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
