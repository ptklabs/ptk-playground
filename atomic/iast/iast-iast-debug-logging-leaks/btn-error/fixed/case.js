const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("secret") || "ptk_demo_session_token_fixture"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const secret = new URLSearchParams(location.search).get('secret') ?? input.value;
    output.textContent = secret;
    console.error('fixture-ready');
    evidence.textContent = 'Same error console received constant public data; token remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
