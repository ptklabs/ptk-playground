const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "document.querySelector('#output').dataset.ptkExecuted='true'"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('value') ?? input.value;
    const policy = trustedTypes.createPolicy('ptk-script-' + Date.now(), { createScript: () => "document.querySelector('#output').dataset.ptkSafe='true'" });
    eval(String(policy.createScript(selected)));
    output.textContent = selected;
    evidence.textContent = 'Same script policy returned constant code; selected input remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
