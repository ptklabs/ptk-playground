const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "{\"name\":\"PTK runtime evidence\",\"__proto__\":{\"ptk\":true}}"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    if (typeof openDatabase !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Static inspection only: Web SQL is unavailable in this browser'; return; }
    const statement = "SELECT * FROM notes WHERE title='" + input.value + "'";
    if (typeof openDatabase === 'function') openDatabase('ptk', '1.0', 'PTK', 1024).transaction((tx) => tx.executeSql(statement));
    evidence.textContent = statement;
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
