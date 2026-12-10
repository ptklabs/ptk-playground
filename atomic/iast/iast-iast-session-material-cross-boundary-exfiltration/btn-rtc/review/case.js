const input = document.querySelector('#case-input')
const output = document.querySelector('#output')
const evidence = document.querySelector('#evidence')

input.value = "<strong data-ptk-evidence=\"runtime\">PTK runtime evidence</strong>"

document.querySelector('#run-case').addEventListener('click', async () => {
  evidence.dataset.state = 'running'
  evidence.textContent = 'Running…'
  try {
    const sender = new RTCPeerConnection({ iceServers: [] });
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
    }
    evidence.dataset.state = 'complete'
  } catch (error) {
    evidence.dataset.state = 'boundary'
    evidence.textContent = 'Operation failed: ' + error.name + ': ' + error.message
  }
})
