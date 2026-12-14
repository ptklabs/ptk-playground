const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "./case-script.js"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const selected = new URLSearchParams(location.search).get('value') ?? input.value;
    const policy = trustedTypes.createPolicy('ptk-url-' + Date.now(), { createScriptURL: () => './fixed-script.js' });
    const script = document.createElement('script');
    await new Promise((resolve, reject) => { script.onload = resolve; script.onerror = () => reject(new Error('Prepared script did not load')); script.src = policy.createScriptURL(selected); document.head.appendChild(script); });
    output.textContent = selected;
    evidence.textContent = 'Same script URL policy returned a constant URL; selected input remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
