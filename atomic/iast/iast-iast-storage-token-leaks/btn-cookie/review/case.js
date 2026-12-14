const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("token") || "ptk_demo_session_token_fixture"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const token = new URLSearchParams(location.search).get('token') ?? input.value;
    output.textContent = token;
    document.cookie = 'ptkAtomicDemoSession=' + encodeURIComponent(token) + '; path=/; SameSite=Lax';
    evidence.textContent = 'Demo session token persisted in a script-readable cookie';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
