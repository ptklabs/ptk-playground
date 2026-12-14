window.addEventListener('message', event => parent.postMessage({ fixtureKind: 'received', value: String(event.data) }, event.origin));
parent.postMessage({ fixtureKind: 'ready' }, '*');
