const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = new URLSearchParams(location.search).get("value") || "mark()"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const mode = new URLSearchParams(location.search).get('source') || 'form';
    let selected;
    if (mode === 'cookie') { document.cookie = 'ptkAngularExpr=' + encodeURIComponent(input.value) + '; SameSite=Lax; path=/'; selected = decodeURIComponent(document.cookie.split('; ').find(part => part.startsWith('ptkAngularExpr='))?.slice('ptkAngularExpr='.length) || ''); }
    else if (mode === 'localStorage') { localStorage.setItem('ptkAngularExpr', input.value); selected = localStorage.getItem('ptkAngularExpr'); }
    else if (mode === 'postMessage') { selected = await new Promise(resolve => { const receive = event => { if (event.source !== window || event.data?.fixtureKind !== 'angular-expression') return; window.removeEventListener('message', receive); resolve(event.data.expression); }; window.addEventListener('message', receive); window.postMessage({ fixtureKind: 'angular-expression', expression: input.value }, location.origin); }); }
    else if (mode === 'form') selected = input.value;
    else throw new Error('Unsupported expression source');
    const injector = angular.element(document.documentElement).injector();
    const parseExpression = injector.get('$parse');
    const result = parseExpression('value + 1')({ value: 2, mark: () => { output.dataset.ptkExecuted = 'true'; return 3; } });
    output.textContent = String(result);
    evidence.textContent = 'Same source was read; AngularJS parsed a constant expression';
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
