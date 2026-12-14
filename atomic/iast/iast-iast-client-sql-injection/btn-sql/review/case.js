const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "' OR '1'='1"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    if (typeof openDatabase !== 'function') { evidence.dataset.state = 'unsupported'; evidence.textContent = 'Web SQL is unavailable in this browser'; return; }
    const selected = new URLSearchParams(location.search).get('value') || input.value;
    const database = openDatabase('ptk-atomic-sql', '1.0', 'PTK atomic fixture', 1048576);
    const titles = await new Promise((resolve, reject) => { let rows = []; database.transaction(tx => { tx.executeSql('CREATE TABLE IF NOT EXISTS notes (title TEXT)'); tx.executeSql('DELETE FROM notes'); tx.executeSql('INSERT INTO notes (title) VALUES (?)', ['public']); tx.executeSql('INSERT INTO notes (title) VALUES (?)', ['private']); tx.executeSql("SELECT title FROM notes WHERE title='" + selected + "'", [], (_tx, result) => { rows = Array.from({ length: result.rows.length }, (_, index) => result.rows.item(index).title); }); }, reject, () => resolve(rows)); });
    output.textContent = titles.join(',');
    evidence.textContent = 'Selected value changed the Web SQL query result';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
