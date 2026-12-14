window.addEventListener('message', event => parent.postMessage({ fixtureKind: 'received', value: String(event.data) }, '*'));
parent.postMessage({ fixtureKind: 'ready' }, '*');
