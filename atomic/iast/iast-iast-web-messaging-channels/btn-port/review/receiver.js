window.addEventListener('message', event => { if (event.data?.fixtureKind !== 'port-setup' || !event.ports[0]) return; const port = event.ports[0]; port.onmessage = message => parent.postMessage({ fixtureKind: 'received', value: String(message.data) }, '*'); parent.postMessage({ fixtureKind: 'port-ready' }, '*'); });
parent.postMessage({ fixtureKind: 'ready' }, '*');
