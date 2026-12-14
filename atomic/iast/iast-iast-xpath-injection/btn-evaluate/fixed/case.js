const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("expr") || "//*[@id='ptk-fixture-private-note']"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const expression = new URLSearchParams(location.search).get('expr') ?? input.value;
    const note = document.createElement('div');
    note.id = 'ptk-fixture-private-note';
    note.hidden = true;
    note.textContent = 'PTK synthetic private note';
    document.body.appendChild(note);
    const selected = document.evaluate("//*[@id='output']", document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    if (selected !== output) throw new Error('Constant XPath control did not select output');
    output.textContent = expression;
    evidence.textContent = 'Same XPath evaluator received a constant selector; query expression remained text';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
