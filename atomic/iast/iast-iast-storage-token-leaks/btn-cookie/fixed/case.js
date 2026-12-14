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
    document.cookie = 'ptkAtomicPublicNotice=fixture-ready; path=/; SameSite=Lax';
    evidence.textContent = 'Same cookie setter stored constant public data; token remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
