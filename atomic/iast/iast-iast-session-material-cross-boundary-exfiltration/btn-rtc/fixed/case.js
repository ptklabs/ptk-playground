const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    if (new URLSearchParams(location.search).get('mode') === 'cross-origin') { const selected = new URLSearchParams(location.search).get('secret') || input.value;
    localStorage.setItem('ptkAtomicRtcSession', selected);
    const outgoing = localStorage.getItem('ptkAtomicRtcSession');
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) { evidence.dataset.state = 'unsupported'; evidence.textContent = 'This local cross-origin pair needs localhost or 127.0.0.1 hosting'; return; }
    const receiverUrl = new URL('./receiver.html', location.href);
    receiverUrl.hostname = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
    const frame = document.querySelector('#preview');
    frame.hidden = false;
    const waitFor = kind => new Promise((resolve, reject) => { const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Cross-origin RTC receiver timed out: ' + kind)); }, 6000); const receive = event => { if (event.source !== frame.contentWindow || event.origin !== receiverUrl.origin || event.data?.fixtureKind !== kind) return; clearTimeout(timer); window.removeEventListener('message', receive); resolve(event.data); }; window.addEventListener('message', receive); });
    const ready = waitFor('ready');
    frame.src = receiverUrl.href;
    await ready;
    const sender = new RTCPeerConnection({ iceServers: [] });
    const channel = sender.createDataChannel('ptk-cross-origin');
    const localDescription = description => ({ type: description.type, sdp: description.sdp.split('\r\n').map(line => { if (!line.startsWith('a=candidate:')) return line; const fields = line.split(' '); if (fields[7] === 'host') fields[4] = '127.0.0.1'; return fields.join(' '); }).join('\r\n') });
    const gathered = peer => peer.iceGatheringState === 'complete' ? Promise.resolve() : new Promise(resolve => { const changed = () => { if (peer.iceGatheringState === 'complete') { peer.removeEventListener('icegatheringstatechange', changed); resolve(); } }; peer.addEventListener('icegatheringstatechange', changed); });
    try {
      await sender.setLocalDescription(await sender.createOffer());
      await gathered(sender);
      const answer = waitFor('answer');
      frame.contentWindow.postMessage({ fixtureKind: 'offer', description: localDescription(sender.localDescription) }, receiverUrl.origin);
      await sender.setRemoteDescription((await answer).description);
      await Promise.race([channel.readyState === 'open' ? Promise.resolve() : new Promise(resolve => { channel.onopen = resolve; }), new Promise((_, reject) => setTimeout(() => reject(new Error('RTC channel did not open')), 6000))]);
      const delivered = waitFor('received');
      channel.send('public-fixture-value');
      const receipt = await delivered;
      output.textContent = receipt.value;
      output.dataset.ptkReceiverOrigin = receiverUrl.origin;
      evidence.textContent = 'Same cross-origin RTCDataChannel delivered constant public data';
    } finally { channel.close(); sender.close(); } } else { output.textContent = input.value; evidence.textContent = 'Selected RTC data remained text'; }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
