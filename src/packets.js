import { crc32, encodeMessage } from './integrity.js';
import { fragmentForMtu, forwardFragment, reassembleFragments } from './fragmentation.js';
export const read16 = (b, i) => (b[i] << 8) | b[i + 1];
const write16 = (b, i, n) => { b[i] = (n >>> 8) & 255; b[i + 1] = n & 255; };
export function checksum(b) {
  let sum = 0;
  for (let i = 0; i < b.length; i += 2) sum += (b[i] << 8) | (b[i + 1] || 0);
  while (sum >>> 16) sum = (sum & 65535) + (sum >>> 16);
  return (~sum) & 65535;
}
const pseudo = (ip, length) => [...ip.slice(12, 20), 0, ip[9], length >>> 8, length & 255];
const macs = [ [2,0,0,0,1,10], [2,0,0,0,1,1], [2,0,0,0,2,1], [2,0,0,0,2,2], [2,0,0,0,3,1], [2,0,0,0,3,20], [2,0,0,0,2,3], [2,0,0,0,3,2] ];
export const labLinks = [[0, 1], [1, 2], [2, 3], [3, 9], [2, 5], [5, 9], [3, 6], [6, 7], [6, 8], [9, 4], [9, 10], [10, 4]];
const fragmentPaths = [[10, 11], [9]];
export const destinations = [
  { name: 'Server', ip: [10, 0, 0, 20] },
  { name: 'Host A', ip: [172, 16, 0, 10] },
  { name: 'Host B', ip: [172, 16, 0, 11] },
];
export const connectedLinks = () => labLinks.map(() => true);
export function destinationInfo(index, lanMode) {
  const target = destinations[index];
  return index && lanMode === 'router' ? { ...target, ip: [172, 16, index, target.ip[3]] } : target;
}

export function deviceRoutes(device, links, lanMode) {
  const subnet = lanMode === 'router' ? '172.16.0.0/16' : '172.16.0.0/24';
  const hostRows = [1, 2].map(index => ({
    prefix: `172.16.${index}.0/24`, next: destinations[index].name, up: links[6 + index],
  }));
  const rows = {
    gateway: [
      { prefix: subnet, next: lanMode === 'router' ? 'LAN Router' : 'Direct LAN', up: links[6] },
      { prefix: '10.0.0.0/24', next: 'Firewall', up: links[3] && links[9] },
    ],
    backup: [
      { prefix: 'Upstream link', next: 'Main Router', up: links[4], directLink: true },
      { prefix: subnet, next: 'Firewall', up: links[5] && links[3] && links[6] },
      { prefix: '10.0.0.0/24', next: 'Firewall', up: links[5] && links[9] },
    ],
    firewall: [
      { prefix: subnet, next: 'Subnet Router', up: links[3] && links[6] },
      { prefix: '10.0.0.0/24', next: 'Direct server link', up: links[9] },
    ],
    lan: lanMode === 'router' ? hostRows : [],
  };
  return rows[device] ?? [];
}

export function routeChoices(links, destination = 0, multipath = false) {
  return [false, true].map(alternate => {
    const path = destination
      ? (alternate ? [4, 5, 3, 6, 6 + destination] : [2, 6, 6 + destination])
      : [alternate ? 4 : 2, alternate ? 5 : 3];
    const exitCost = destination ? 0 : links[9] ? 1 : multipath && links[10] && links[11] ? 2 : Infinity;
    return { alternate, distance: path.every(link => links[link]) ? path.length + exitCost : Infinity };
  });
}

export function currentLink(state) {
  if (state.hop === 5) return state.destination ? 3 : 9;
  if (state.destination && state.alternate && state.hop === 3) return 5;
  if (state.destination && state.hop >= 3) return state.hop === 3 ? 6 : 6 + state.destination;
  return state.alternate && state.hop >= 2 ? state.hop + 2 : state.hop;
}
export function framePacket(ip, hop = 0, alternate = false, subnetHost = 0, towardSubnet = false) {
  const pair = hop < 2 ? 0 : hop === 2 ? 2 : 4;
  const source = alternate && hop === 3 ? 7 : pair;
  const destination = alternate && hop === 2 ? 6 : pair + 1;
  let targetMac = macs[destination];
  let sourceMac = macs[source];
  if (subnetHost) {
    targetMac = [2, 0, 0, 4, 0, 9 + subnetHost];
    sourceMac = [2, 0, 0, 4, hop === 4 ? subnetHost : 0, 1];
  } else if (hop === 3) {
    targetMac = towardSubnet && !alternate ? [2, 0, 0, 4, 0, 2] : [2, 0, 0, 3, 1, alternate ? 2 : 1];
  } else if (hop === 5) {
    targetMac = towardSubnet ? macs[4] : macs[5];
    sourceMac = [2, 0, 0, 3, towardSubnet ? 1 : 2, 1];
  }
  const body = [...targetMac, ...sourceMac, 8, 0, ...ip];
  while (body.length < 60) body.push(0);
  const crc = crc32(body);
  return [...body, crc & 255, (crc >>> 8) & 255, (crc >>> 16) & 255, crc >>> 24];
}
export function makeFrame(data, protocol = 'TCP', destination = 0, lanMode = 'switch', allowFragments = false) {
  const tcp = protocol === 'TCP';
  const transport = Array(tcp ? 20 : 8).fill(0);
  write16(transport, 0, 49152); write16(transport, 2, 9000);
  if (tcp) { transport[7] = 1; transport[11] = 1; transport[12] = 0x50; transport[13] = 0x18; write16(transport, 14, 4096); }
  else write16(transport, 4, transport.length + data.length);
  transport.push(...data);
  const ip = [0x45,0,0,0,0x12,0x34,0x40,0,64,tcp ? 6 : 17,0,0,192,168,1,10,...destinationInfo(destination, lanMode).ip];
  if (allowFragments) ip[6] = 0;
  write16(ip, 2, 20 + transport.length);
  let transportCheck = checksum([...pseudo(ip, transport.length), ...transport]);
  if (!tcp && transportCheck === 0) transportCheck = 65535;
  write16(transport, tcp ? 16 : 6, transportCheck);
  write16(ip, 10, checksum(ip));
  return framePacket([...ip, ...transport]);
}
export function inspectChecks(frame) {
  const end = frame.length - 4;
  const received = (frame[end] | (frame[end + 1] << 8) | (frame[end + 2] << 16) | (frame[end + 3] << 24)) >>> 0;
  const ip = frame.slice(14, 34);
  const length = read16(ip, 2);
  const transport = frame.slice(34, 14 + length);
  return {
    received,
    calculated: crc32(frame.slice(0, end)),
    ipResult: checksum(ip),
    transportResult: checksum([...pseudo(ip, transport.length), ...transport]),
  };
}
export function checks(frame) {
  const audit = inspectChecks(frame);
  return {
    ethernet: audit.received === audit.calculated,
    ip: audit.ipResult === 0,
    transport: audit.transportResult === 0,
  };
}
export function routeFrame(frame, hop, alternate, subnetHost, towardSubnet) {
  const ip = frame.slice(14, 14 + read16(frame, 16));
  ip[8]--; ip[10] = 0; ip[11] = 0;
  write16(ip, 10, checksum(ip.slice(0, 20)));
  return framePacket(ip, hop, alternate, subnetHost, towardSubnet);
}
export function payload(frame) {
  const size = frame[23] === 6 ? 20 : 8;
  return frame.slice(34 + size, 14 + read16(frame, 16));
}
const names = ['Laptop', 'Switch', 'Router', 'Gateway', 'Server'];
const event = (s, text, update = {}) => ({ ...s, ...update, progress: 0, events: [text, ...s.events].slice(0, 30) });
export function initial(protocol = 'TCP', text = 'Hello', destination = 0, lanMode = 'switch', serverMtu = 1500) {
  const data = encodeMessage(text);
  const frame = makeFrame(data, protocol, destination, lanMode, destination === 0 && serverMtu < 1500);
  return { status: 'idle', protocol, destination, lanMode, serverMtu, phase: 'application', frame, originalFrame: [...frame], data, hop: 0, progress: 0, attempt: 1, dirty: false, events: ['Ready. Start a transmission to build the packet layer by layer.'] };
}
export function prepareBitEditing(protocol = 'TCP', text = 'Hello', destination = 0, lanMode = 'switch', serverMtu = 1500) {
  let state = { ...initial(protocol, text, destination, lanMode, serverMtu), status: 'paused' };
  while (state.phase !== 'wire') state = nextEvent(state, [true, true, true, true]);
  return event(state, 'Frame paused on the wire. Select any field, then click a bit to flip it.', { status: 'paused' });
}
export function nextEvent(s, links) {
  const target = destinationInfo(s.destination ?? 0, s.lanMode);
  if (s.phase === 'arp-request') {
    if (!(s.hop === 4 || links[6]) || !links[6 + s.destination]) return loseFrame(s, 'ARP received no reply from the destination.');
    return event(s, `${target.name} owns ${target.ip.join('.')} and replies with its MAC. Other hosts stay silent.`, { phase: 'arp-reply' });
  }
  if (s.phase === 'arp-reply') {
    const frame = routeFrame(s.frame, s.hop, false, s.destination);
    const router = s.hop === 4 ? 'LAN Router' : 'Subnet Router';
    return event(s, `${router}: used the ARP reply, decremented TTL and built a new Ethernet frame.`, { frame, originalFrame: [...frame], phase: 'route-frame' });
  }
  if (s.phase === 'retry-wait') {
    const retry = initial(s.protocol, new TextDecoder().decode(new Uint8Array(s.data)), s.destination, s.lanMode, s.serverMtu);
    return event(s, 'TCP timeout: no acknowledgment arrived. The sender retransmits.', { ...retry, events: s.events, status: s.status, attempt: 2, alternate: false });
  }
  if (s.phase === 'application') return event(s, `Transport: added ${s.protocol === 'TCP' ? 20 : 8} header bytes and calculated the transport checksum.`, { phase: 'transport' });
  if (s.phase === 'transport') return event(s, 'Network: added 20 IPv4 header bytes, including TTL and header checksum.', { phase: 'ip' });
  if (s.phase === 'ip') return event(s, 'Link: added Ethernet addresses, padding if needed, and a calculated frame check sequence.', { phase: 'ethernet' });
  if (s.phase === 'ethernet') return event(s, 'Sending the serialized frame onto the link.', { phase: 'wire' });
  if (s.phase === 'route-ip') {
    if (s.destination && s.hop === 3 && !s.alternate && s.lanMode !== 'router') {
      return event(s, `Subnet Router matched 172.16.0.0/24. ARP broadcasts: Who has ${target.ip.join('.')}?`, { phase: 'arp-request' });
    }
    const choice = s.hop === 2
      ? routeChoices(links, s.destination, read16(s.frame, 16) > s.serverMtu).find(route => Number.isFinite(route.distance))
      : { alternate: s.alternate };
    if (!choice) return loseFrame(s, 'Router has no route to the destination.');
    const frame = routeFrame(s.frame, s.hop, choice.alternate, 0, Boolean(s.destination));
    const nextHop = s.hop === 2 ? (choice.alternate ? 'Backup gateway' : 'Subnet Router')
      : s.hop === 3 ? (s.destination && !s.alternate ? 'LAN Router' : 'Firewall') : s.destination ? 'Subnet Router' : 'Server';
    return event(s, `Forwarding via ${nextHop}: decreased TTL and updated the IPv4 checksum.`, { frame, originalFrame: [...frame], phase: 'route-frame', alternate: choice.alternate });
  }
  if (s.phase === 'route-frame') {
    if (s.hop === 5 && !s.destination && read16(s.frame, 16) > s.serverMtu) {
      if (s.frame[20] & 0x40) return loseFrame(s, 'Firewall: packet exceeds the MTU and Don’t Fragment is set.');
      const paths = fragmentPaths.filter(path => path.every(link => links[link]));
      if (!paths.length) return loseFrame(s, 'Firewall has no available fragment path to the server.');
      const fragments = fragmentForMtu(s.frame, s.serverMtu).map((fragment, index) => ({
        ...fragment, label: String(index + 1), path: paths[index % paths.length], leg: 0,
      }));
      return event(s, `Firewall: packet exceeds the ${s.serverMtu}-byte MTU. Sending ${fragments.length} IPv4 fragments.`, {
        phase: 'fragment-transit', fragments, fragmentRound: 0,
      });
    }
    return event(s, 'Forwarder added outgoing Ethernet addresses and a new FCS.', { phase: 'wire' });
  }
  if (s.phase === 'reassemble') {
    const ip = [...s.frame.slice(14, 34), ...reassembleFragments(s.fragments)];
    const frame = framePacket(ip, 5);
    if (!checks(frame).transport) return loseFrame(s, 'Server: transport checksum failed after IPv4 reassembly.');
    return event(s, 'Server: IPv4 reassembled the original payload and passed it to transport.', {
      frame, originalFrame: [...frame], phase: 'receive-transport',
    });
  }
  if (s.phase === 'fragment-transit') return advanceFragments(s, links);
  if (s.phase === 'receive-ip') return event(s, `${target.name}: validated IPv4 and removed its 20-byte header.`, { phase: 'receive-transport' });
  if (s.phase === 'receive-transport') return event(s, `${target.name}: validated the transport checksum and removed its header.`, { phase: 'receive-data' });
  if (s.phase === 'receive-data') return event(s, 'Application received the decoded message.', { phase: 'delivered', status: 'delivered' });
  if (!links[currentLink(s)]) return loseFrame(s, 'Link disconnected: frame lost. TTL did not change.');
  const valid = checks(s.frame);
  if (!valid.ethernet) {
    return loseFrame({ ...s, rejectedFcs: inspectChecks(s.frame) }, 'Bad Ethernet FCS: receiver discarded frame.');
  }
  const receiver = s.hop + 1;
  if (receiver === 1) return event(s, 'Switch: checked FCS and forwarded the same frame. IP and transport headers remain enclosed.', { hop: 1 });
  if (!valid.ip) return event(s, 'Invalid IPv4 checksum: packet discarded.', { status: 'dropped' });
  if (s.hop === 3 && (!s.destination || s.alternate)) {
    if (s.frame[22] <= 1) return loseFrame(s, 'TTL expired at the firewall.');
    return event(s, 'Firewall: the lab allows this packet and looks up its next hop.', { hop: 5, phase: 'route-ip' });
  }
  if (s.hop === 5 && s.destination) {
    if (s.frame[22] <= 1) return loseFrame(s, 'TTL expired at the Subnet Router.');
    return event(s, 'Subnet Router received the packet from the firewall and checks the destination subnet.', { hop: 3, alternate: false, phase: 'route-ip' });
  }
  if (s.destination && receiver === 4) {
    if (s.lanMode === 'router') {
      if (s.frame[22] <= 1) return loseFrame(s, 'TTL expired at LAN Router.');
      return event(s, `LAN Router matched 172.16.${s.destination}.0/24. ARP asks for ${target.ip.join('.')} on that interface only.`, { hop: 4, phase: 'arp-request' });
    }
    const description = s.lanMode === 'hub'
      ? 'Hub repeats the signal on every connected host port. Only the destination accepts the frame.'
      : 'LAN switch forwards the frame only to the port learned from the ARP reply.';
    return event(s, description, { hop: 4 });
  }
  if (s.destination ? receiver === 5 : s.hop === 5) {
    if (!valid.transport) return loseFrame(s, 'Invalid transport checksum: message discarded.');
    return event(s, `${target.name}: checked FCS and removed Ethernet framing and padding.`, { phase: 'receive-ip', progress: 1 });
  }
  if (s.frame[22] <= 1) return loseFrame(s, 'TTL expired: router discarded packet.');
  const receiverName = receiver === 3 ? (s.alternate ? 'Backup gateway' : 'Subnet Router') : names[receiver];
  return event(s, `${receiverName}: checked FCS, removed incoming Ethernet framing, and inspected the IPv4 header.`, { hop: receiver, phase: 'route-ip' });
}
function advanceFragments(state, links) {
  const dropped = state.fragments.some(piece => piece.leg < piece.path.length && !links[piece.path[piece.leg]]);
  if (dropped) return loseFrame(state, 'A fragment was lost on a disconnected link. The server cannot reassemble an incomplete datagram.');
  let split = false;
  const fragmentRound = state.fragmentRound + 1;
  const fragments = state.fragments.flatMap(piece => {
    if (piece.leg === piece.path.length) return [piece];
    const leg = piece.leg + 1;
    if (leg === piece.path.length) return [{ ...piece, leg, arrivalRound: fragmentRound }];
    const forwarded = forwardFragment(piece, 28);
    if (forwarded.length > 1) split = true;
    return forwarded.map((part, index) => ({
      ...part, leg, path: piece.path,
      label: forwarded.length > 1 ? `${piece.label}.${index + 1}` : piece.label,
    }));
  });
  const received = fragments.filter(piece => piece.leg === piece.path.length).length;
  const complete = received === fragments.length;
  const message = split ? 'Relay router: smaller MTU. Split oversized fragments again and forwarded the pieces.'
    : `Server collected ${received} of ${fragments.length} fragments.`;
  return event(state, message, { fragments, fragmentRound, phase: complete ? 'reassemble' : 'fragment-transit' });
}

function loseFrame(s, reason) {
  if (s.protocol === 'TCP' && s.attempt === 1) {
    return event(s, `${reason} TCP is waiting for an acknowledgment.`, { phase: 'retry-wait' });
  }
  return event(s, reason, { status: 'dropped' });
}
export function advance(s, links) {
  if (s.status !== 'playing') return s;
  if (s.progress < 1) return { ...s, progress: Math.min(1, s.progress + .025) };
  return nextEvent(s, links);
}
export function flipFrameBit(s, offset) {
  if (s.status !== 'paused' || s.phase !== 'wire' || s.fragments) return s;
  const frame = [...s.frame]; frame[Math.floor(offset / 8)] ^= 1 << (7 - offset % 8);
  return { ...s, frame, dirty: !checks(frame).ethernet, events: [`Flipped frame bit ${offset}. Checksums were intentionally left unchanged.`, ...s.events].slice(0, 30) };
}
