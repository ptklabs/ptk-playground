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
      channel.send(outgoing);
      const receipt = await delivered;
      output.textContent = receipt.value;
      output.dataset.ptkReceiverOrigin = receiverUrl.origin;
      evidence.textContent = 'Selected value reached a peer in the other origin over RTCDataChannel';
    } finally { channel.close(); sender.close(); } } else { const sender = new RTCPeerConnection({ iceServers: [] });
    const receiver = new RTCPeerConnection({ iceServers: [] });
    const channel = sender.createDataChannel('ptk');
    const bounded = async (promise, label) => {
      let timer;
      try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label)), 4000); })]); }
      finally { clearTimeout(timer); }
    };
    const gathered = (peer) => peer.iceGatheringState === 'complete' ? Promise.resolve() : new Promise((resolve) => {
      const changed = () => { if (peer.iceGatheringState === 'complete') { peer.removeEventListener('icegatheringstatechange', changed); resolve(); } };
      peer.addEventListener('icegatheringstatechange', changed);
    });
    // Both peers live in this tab. Use loopback host candidates and no external ICE service.
    const localDescription = (description) => ({
      type: description.type,
      sdp: description.sdp.split('\r\n').map((line) => {
        if (!line.startsWith('a=candidate:')) return line;
        const fields = line.split(' ');
        if (fields[7] === 'host') fields[4] = '127.0.0.1';
        return fields.join(' ');
      }).join('\r\n')
    });
    try {
      const received = new Promise((resolve) => { receiver.ondatachannel = (event) => { event.channel.onmessage = (message) => { output.textContent = String(message.data); resolve(); }; }; });
      await sender.setLocalDescription(await sender.createOffer());
      await bounded(gathered(sender), 'Local sender ICE gathering timed out');
      await receiver.setRemoteDescription(localDescription(sender.localDescription));
      await receiver.setLocalDescription(await receiver.createAnswer());
      await bounded(gathered(receiver), 'Local receiver ICE gathering timed out');
      await sender.setRemoteDescription(localDescription(receiver.localDescription));
      await bounded(channel.readyState === 'open' ? Promise.resolve() : new Promise((resolve) => { channel.onopen = resolve; }), 'Local RTC channel did not open');
      channel.send(input.value);
      await bounded(received, 'Local RTC message was not received');
      evidence.textContent = 'Value sent and received through loopback RTCDataChannel';
    } finally {
      channel.close();
      sender.close();
      receiver.close();
    } }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
