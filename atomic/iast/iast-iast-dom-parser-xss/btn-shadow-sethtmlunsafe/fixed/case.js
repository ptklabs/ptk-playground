const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "<img data-ptk-evidence=\"runtime\" src=\"data:image/png,invalid\" onerror=\"document.querySelector('#output').dataset.ptkExecuted='true'\">"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    if (new URLSearchParams(location.search).get('source') === 'response') { const receiver = output.shadowRoot || output.attachShadow({ mode: 'open' });
    if (typeof receiver.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'ShadowRoot.setHTMLUnsafe is unavailable in this browser'; return; }
    const response = await fetch('./payload.json').then(result => { if (!result.ok) throw new Error('Response fixture failed'); return result.json(); });
    receiver.setHTMLUnsafe('<p data-ptk-control="constant">Known safe markup</p>');
    output.appendChild(document.createTextNode(response.html));
    evidence.textContent = 'Same response field was fetched; constant markup reached ShadowRoot.setHTMLUnsafe'; } else { const shadow = output.shadowRoot || output.attachShadow({ mode: 'open' });
    if (typeof shadow.setHTMLUnsafe !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'ShadowRoot.setHTMLUnsafe is unavailable in this browser'; return; }
    shadow.setHTMLUnsafe('<p data-ptk-control="constant">Known safe markup</p>');
    evidence.textContent = 'Same ShadowRoot sink received constant markup'; }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
