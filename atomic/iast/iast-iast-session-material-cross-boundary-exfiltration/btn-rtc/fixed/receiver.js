const expectedHost = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
const expectedOrigin = location.protocol + '//' + expectedHost + ':' + location.port;
const localDescription = description => ({ type: description.type, sdp: description.sdp.split('\r\n').map(line => { if (!line.startsWith('a=candidate:')) return line; const fields = line.split(' '); if (fields[7] === 'host') fields[4] = '127.0.0.1'; return fields.join(' '); }).join('\r\n') });
const gathered = peer => peer.iceGatheringState === 'complete' ? Promise.resolve() : new Promise(resolve => { const changed = () => { if (peer.iceGatheringState === 'complete') { peer.removeEventListener('icegatheringstatechange', changed); resolve(); } }; peer.addEventListener('icegatheringstatechange', changed); });
window.addEventListener('message', async event => {
  if (event.source !== parent || event.origin !== expectedOrigin || event.data?.fixtureKind !== 'offer') return;
  const receiver = new RTCPeerConnection({ iceServers: [] });
  receiver.ondatachannel = channelEvent => { channelEvent.channel.onmessage = message => { parent.postMessage({ fixtureKind: 'received', value: String(message.data) }, expectedOrigin); receiver.close(); }; };
  try {
    await receiver.setRemoteDescription(event.data.description);
    await receiver.setLocalDescription(await receiver.createAnswer());
    await gathered(receiver);
    parent.postMessage({ fixtureKind: 'answer', description: localDescription(receiver.localDescription) }, expectedOrigin);
  } catch (error) { receiver.close(); parent.postMessage({ fixtureKind: 'error', name: error.name }, expectedOrigin); }
});
parent.postMessage({ fixtureKind: 'ready' }, '*');
