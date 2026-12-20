import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checksum, makeFrame, checks, routeFrame, payload, initial, prepareBitEditing, nextEvent, flipFrameBit, read16 } from './packets.js';
import { encodeMessage } from './integrity.js';
import { connectedLinks, currentLink, routeChoices, deviceRoutes } from './packets.js';
import { fragmentDatagram, maxFragments, reassembleFragments } from './fragmentation.js';

test('fragments travel on two paths, split again at relay, and reassemble at server', () => {
  let state = { ...initial('TCP', 'Hello', 0, 'switch', 36), status: 'playing' };
  const topology = connectedLinks();
  const arrival = [];
  for (let step = 0; step < 40 && state.status === 'playing'; step++) {
    if (state.phase === 'fragment-transit') {
      for (const piece of state.fragments) {
        assert.equal(checksum(piece.header), 0);
        if (piece.leg === piece.path.length && !arrival.includes(piece.offset)) arrival.push(piece.offset);
        if (piece.label.includes('.')) assert.ok(piece.length <= 28);
      }
    }
    state = nextEvent(state, topology);
  }
  assert.deepEqual(arrival, [2]);
  assert.equal(state.status, 'delivered');
  assert.deepEqual(state.fragments.map(piece => [piece.label, piece.offset, piece.path]), [
    ['1.1', 0, [10, 11]], ['1.2', 1, [10, 11]], ['2', 2, [9]],
  ]);
  assert.deepEqual(state.fragments.map(piece => piece.more), [true, true, false]);
  assert.deepEqual(state.fragments.map(piece => piece.arrivalRound), [2, 2, 1]);
  assert.equal(state.fragments[0].header[8], state.fragments[2].header[8] - 1);
  assert.deepEqual(payload(state.frame), encodeMessage('Hello'));
  assert.deepEqual(checks(state.frame), { ethernet: true, ip: true, transport: true });
});

test('IPv4 fragmentation aligns offsets and reconstructs the transport bytes', () => {
  for (const protocol of ['TCP', 'UDP']) {
    const { frame } = initial(protocol, 'A message to fragment');
    const original = frame.slice(34, 14 + read16(frame, 16));
    for (let count = 2; count <= maxFragments(frame); count++) {
      const fragments = fragmentDatagram(frame, count);
      for (const [index, fragment] of fragments.entries()) {
        assert.equal(checksum(fragment.header), 0);
        assert.equal(Boolean(fragment.header[6] & 0x40), false);
        assert.equal(fragment.more, index < count - 1);
        if (fragment.more) assert.equal(fragment.bytes.length % 8, 0);
      }
      assert.deepEqual(reassembleFragments(fragments.reverse()), original);
    }
  }
});

test('backup gateway keeps its server route when the upstream link goes down', () => {
  const topology = connectedLinks();
  const upstream = () => deviceRoutes('backup', topology).find(route => route.directLink);
  assert.equal(upstream().up, true);
  topology[4] = false;
  assert.equal(upstream().up, false);
  const server = deviceRoutes('backup', topology).find(route => route.prefix === '10.0.0.0/24');
  assert.equal(server.up, true);
});

test('LAN router uses separate host networks and adds a forwarding hop', () => {
  for (const destination of [1, 2]) {
    const topology = connectedLinks();
    const routes = deviceRoutes('lan', topology, 'router');
    assert.equal(routes[destination - 1].prefix, `172.16.${destination}.0/24`);
    let state = { ...initial('UDP', 'Hello', destination, 'router'), status: 'playing' };
    for (let step = 0; step < 26 && state.status === 'playing'; step++) {
      if (state.phase === 'arp-request') assert.equal(state.hop, 4);
      state = nextEvent(state, topology);
    }
    assert.equal(state.status, 'delivered');
    assert.equal(state.frame[22], 61);
    assert.deepEqual(state.frame.slice(30, 34), [172, 16, destination, 9 + destination]);
  }
});

test('selected subnet hosts get ARP resolution and delivery in switch and hub modes', () => {
  for (const mode of ['switch', 'hub']) {
    for (const destination of [1, 2]) {
      let state = { ...initial('TCP', 'Hello', destination, mode), status: 'playing' };
      const phases = [];
      for (let step = 0; step < 24 && state.status === 'playing'; step++) {
        phases.push(state.phase);
        state = nextEvent(state, connectedLinks());
      }
      assert.equal(state.status, 'delivered');
      assert.ok(phases.includes('arp-request') && phases.includes('arp-reply'));
      assert.equal(currentLink(state), 6 + destination);
      assert.equal(state.frame[33], 9 + destination);
      assert.equal(state.frame[5], 9 + destination);
      assert.equal(state.frame[22], 62);
      assert.equal(checks(state.frame).transport, true);
    }
  }
});

test('router chooses the backup after the primary branch loses its server link', () => {
  const topology = connectedLinks();
  topology[3] = false;
  assert.equal(routeChoices(topology)[0].distance, Infinity);
  let state = { ...initial(), status: 'playing' };
  for (let step = 0; step < 20 && state.status === 'playing'; step++) {
    state = nextEvent(state, topology);
  }
  assert.equal(state.status, 'delivered');
  assert.equal(state.alternate, true);
  assert.equal(state.frame[22], 61);
});

test('Host B remains reachable through backup gateway, firewall and subnet router', () => {
  const topology = connectedLinks();
  topology[2] = false;
  assert.equal(routeChoices(topology, 2)[0].distance, Infinity);
  let state = { ...initial('TCP', 'Hello', 2), status: 'playing' };
  const traversed = [];
  for (let step = 0; step < 30 && state.status === 'playing'; step++) {
    if (state.phase === 'wire') traversed.push(currentLink(state));
    state = nextEvent(state, topology);
  }
  assert.deepEqual(traversed, [0, 1, 4, 5, 3, 6, 8]);
  assert.equal(state.status, 'delivered');
  assert.equal(state.frame[22], 60);
});

test('a broken in-flight link preserves TTL and only TCP schedules a retry', () => {
  const topology = connectedLinks();
  topology[2] = false;
  for (const protocol of ['TCP', 'UDP']) {
    const frame = { ...initial(protocol), phase: 'wire', hop: 2, status: 'playing' };
    assert.equal(currentLink(frame), 2);
    const lost = nextEvent(frame, topology);
    assert.equal(lost.frame[22], frame.frame[22]);
    if (protocol === 'UDP') {
      assert.equal(lost.status, 'dropped');
    } else {
      assert.equal(lost.phase, 'retry-wait');
      assert.equal(nextEvent(lost, topology).attempt, 2);
    }
  }
});
const links = connectedLinks();
test('IPv4 checksum agrees with a known header vector', () => {
  const header = [0x45,0,0,0x73,0,0,0x40,0,0x40,0x11,0,0,0xc0,0xa8,0,1,0xc0,0xa8,0,0xc7];
  assert.equal(checksum(header), 0xb861);
});
for (const protocol of ['TCP','UDP']) {
  test(`${protocol}: serialization lengths, checksums, padding and payload`, () => {
    for (const message of ['', 'Hello', '🌍', 'x'.repeat(32)]) {
      const data = encodeMessage(message);
      const f = makeFrame(data, protocol);
      const header = protocol === 'TCP' ? 20 : 8;
      assert.equal(read16(f,16), 20 + header + data.length);
      assert.equal(f.length, Math.max(60, 14 + 20 + header + data.length) + 4);
      assert.deepEqual(payload(f), data);
      assert.deepEqual(checks(f), { ethernet:true, ip:true, transport:true });
    }
  });
  test(`${protocol}: router replaces link addresses and IPv4 TTL/checksum only`, () => {
    const f = makeFrame(encodeMessage('Hello'), protocol);
    const next = routeFrame(f,2);
    assert.notDeepEqual(next.slice(0,12),f.slice(0,12));
    assert.equal(next[22],63);
    assert.deepEqual(next.slice(26,34),f.slice(26,34));
    assert.deepEqual(next.slice(34,-4),f.slice(34,-4));
    assert.deepEqual(checks(next), {ethernet:true,ip:true,transport:true});
  });
  test(`${protocol}: every frame bit corruption is detected by FCS`, () => {
    const f = makeFrame(encodeMessage('Hello'), protocol);
    for(let offset=0;offset<f.length*8;offset++) {
      const changed=[...f]; changed[offset>>3]^=1<<(7-offset%8);
      assert.equal(checks(changed).ethernet,false);
    }
  });
  test(`${protocol}: complete lifecycle unwraps the destination message`, () => {
    let s={...initial(protocol),status:'playing'};
    const phases=[];
    for(let i=0;i<30 && s.status==='playing';i++){ phases.push(s.phase); s=nextEvent(s,links); }
    assert.equal(s.status,'delivered');
    assert.equal(s.frame[22],61);
    for(const phase of ['application','transport','ip','ethernet','wire','route-ip','route-frame','receive-ip','receive-transport','receive-data']) assert.ok(phases.includes(phase),phase);
  });
}
test('switch preserves exact frame bytes',()=>{
  const s={...initial(),status:'playing',phase:'wire'};
  const next=nextEvent(s,links); assert.equal(next.hop,1); assert.deepEqual(next.frame,s.frame);
});
test('corruption retry restores original bytes; UDP drops instead',()=>{
  for(const protocol of ['TCP','UDP']){
    let s={...initial(protocol),status:'paused',phase:'wire'};
    s=flipFrameBit(s,300);
    assert.equal(checks(s.frame).ethernet,false);
    s=nextEvent({...s,status:'playing'},links);
    if(protocol==='UDP') assert.equal(s.status,'dropped');
    else {
      assert.equal(s.phase,'retry-wait');
      assert.equal(s.attempt,1);
      assert.notEqual(s.rejectedFcs.received, s.rejectedFcs.calculated);
      s=nextEvent(s,links);
      assert.equal(s.attempt,2);
      assert.equal(s.phase,'application');
      assert.ok(checks(s.frame).ethernet);
    }
  }
});
test('bit edits are restricted to paused frames in transit',()=>{
  const s=initial(); assert.equal(flipFrameBit(s,0),s);
});
test('bit editing mode prepares an editable frame on the wire',()=>{
  const s=prepareBitEditing('UDP','Edit me');
  assert.equal(s.status,'paused');
  assert.equal(s.phase,'wire');
  assert.equal(s.protocol,'UDP');
  const changed=flipFrameBit(s,0);
  assert.notDeepEqual(changed.frame,s.frame);
  assert.equal(changed.dirty,true);
});
