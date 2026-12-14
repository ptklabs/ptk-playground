const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "ptk-runtime-evidence"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    if (new URLSearchParams(location.search).get('mode') === 'external') { const params = new URLSearchParams(location.search);
    const secret = params.get('secret') || input.value;
    const target = new URL('https://example.invalid/ptk-exfil-fixture');
    const slot = params.get('slot') || 'header';
    const request = new XMLHttpRequest();
    if (slot === 'url') { target.searchParams.set('value', 'public-fixture-value'); request.open('GET', target.href); request.send(); }
    else if (slot === 'body') { request.open('POST', target.href); request.send('public-fixture-value'); }
    else { request.open('GET', target.href); request.setRequestHeader('X-PTK-Value', 'public-fixture-value'); request.send(); }
    output.textContent = secret;
    evidence.textContent = 'Constant public data crossed the request API; selected secret stayed local'; } else { output.textContent = input.value;
    evidence.textContent = 'Untrusted value kept as data; executable, navigation and request boundaries use constants'; }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
