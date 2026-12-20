import { useEffect, useState } from 'react';
import './lab.css';
import { initial, prepareBitEditing, advance, nextEvent, flipFrameBit, connectedLinks, currentLink, labLinks, routeChoices, destinations, destinationInfo, deviceRoutes, read16 } from './packets.js';
import PacketInspector from './PacketInspector.jsx';
import FragmentDelivery from './FragmentDelivery.jsx';

const nodes = [
  { id: 'laptop', name: 'Laptop', ip: '192.168.1.10', x: 10, y: 52, icon: '▣' },
  { id: 'switch', name: 'Switch', ip: '', x: 30, y: 52, icon: '▦' },
  { id: 'router', name: 'Router', ip: '192.168.1.1', x: 50, y: 52, icon: '◉' },
  { id: 'gateway', name: 'Subnet Router', ip: '172.16.0.1', x: 66, y: 30, icon: '◉' },
  { id: 'server', name: 'Server', ip: '10.0.0.20', x: 93, y: 52, icon: '▤' },
  { id: 'backup', name: 'Backup gateway', ip: '10.0.0.2', x: 68, y: 82, icon: '◉' },
  { id: 'lan', name: 'LAN switch', ip: '', x: 56, y: 13, icon: '▦' },
  { id: 'host-a', name: 'Host A', ip: '172.16.0.10', x: 38, y: 15, icon: '▣' },
  { id: 'host-b', name: 'Host B', ip: '172.16.0.11', x: 85, y: 15, icon: '▣' },
  { id: 'firewall', name: 'Firewall', ip: '10.0.0.1', x: 77, y: 52, icon: '▥' },
  { id: 'relay', name: 'Relay router', ip: '', x: 85, y: 31, icon: '◉' },
];
export default function NetworkSimulator() {
  const [sim, setSim] = useState(initial);
  const [protocol, setProtocol] = useState('TCP');
  const [destination, setDestination] = useState(0);
  const [lanMode, setLanMode] = useState('switch');
  const [edgeView, setEdgeView] = useState('firewall');
  const [links, setLinks] = useState(connectedLinks);
  const [serverMtu, setServerMtu] = useState(1500);
  const [zoom, setZoom] = useState(1);
  const [detail, setDetail] = useState('network');
  const [speed, setSpeed] = useState(1);
  const [message, setMessage] = useState('Hello');
  const [selected, setSelected] = useState(null);
  const [selectedFragment, setSelectedFragment] = useState(null);
  useEffect(() => {
    if (sim.status !== 'playing') return;
    const timer = setInterval(() => setSim(s => advance(s, links, protocol)), 40 / speed);
    return () => clearInterval(timer);
  }, [sim.status, links, protocol, speed]);
  const createPacket = () => initial(protocol, message || 'Hello', destination, lanMode, serverMtu);
  const startPacket = status => {
    setSelectedFragment(null);
    setSim({ ...createPacket(), status });
  };
  const send = () => startPacket('playing');
  const editBits = () => {
    setSelectedFragment(null);
    setSim(prepareBitEditing(protocol, message || 'Hello', destination, lanMode, serverMtu));
    setDetail('bits');
  };
  const reset = () => { setSim(initial()); setLinks(connectedLinks()); setServerMtu(1500); setProtocol('TCP'); setDestination(0); setLanMode('switch'); setMessage('Hello'); setZoom(1); setDetail('network'); setSelected(null); setSelectedFragment(null); };
  const flip = offset => setSim(s => flipFrameBit(s, offset));
  const stepPaused = () => setSim(state => {
    if (state.status !== 'paused') return state;
    return nextEvent(state, links);
  });
  const active = ['playing', 'paused'].includes(sim.status);
  const link = labLinks[currentLink(sim)];
  const [from, to] = (sim.hop === 5 && sim.destination ? [...link].reverse() : link).map(index => nodes[index]);
  const pulseProgress = sim.status === 'paused' && sim.progress === 0 ? .5 : sim.progress;
  const progress = sim.phase === 'wire' ? pulseProgress
    : sim.phase.startsWith('receive') || sim.phase === 'reassemble' ? 1 : 0;
  const x = from.x + (to.x - from.x) * progress;
  const y = from.y + (to.y - from.y) * progress;
  const routes = routeChoices(links, destination, read16((active ? sim : createPacket()).frame, 16) > serverMtu);
  const best = routes.find(route => Number.isFinite(route.distance));
  const localRoutes = deviceRoutes(selected?.id, links, lanMode);
  const target = destinationInfo(destination, lanMode);
  const lanName = { switch: 'LAN switch', hub: 'LAN hub', router: 'LAN Router' }[lanMode];
  const arp = sim.phase === 'arp-request' || sim.phase === 'arp-reply';
  const hubRepeat = sim.phase === 'wire' && sim.hop === 4 && sim.lanMode === 'hub';
  const ttl = sim.frame[22];
  return <main className="lab">
    <header className="top"><div><span className="eyebrow">INTERACTIVE NETWORK LAB</span><h1>Internet, up close<span>.</span></h1></div><div className="topright"><span className="status"><i /> {sim.status.toUpperCase()}</span><button onClick={reset}>↺ Reset lab</button></div></header>
    <div className="workspace"><section className="world"><div className="worldhead"><div><span className="eyebrow">01 / THE NETWORK</span><h2>Follow the packet</h2><p>Click a link to disconnect it. Select a device to inspect it.</p></div><div className="zoom"><button onClick={() => setZoom(z => Math.max(1, z - .25))}>−</button><span>{Math.round(zoom * 100)}%</span><button onClick={() => setZoom(z => Math.min(2, z + .25))}>+</button></div></div>
      <div className="canvas"><div className="map" style={{ transform: `scale(${zoom})` }}>
        <svg viewBox="0 0 1000 500" preserveAspectRatio="none" className="wires">
          {labLinks.map(([a, b], index) => {
            if (index >= 10 && serverMtu === 1500) return null;
            const toggle = () => setLinks(previous => previous.map((up, i) => i === index ? !up : up));
            const coordinates = { x1: nodes[a].x * 10, y1: nodes[a].y * 5, x2: nodes[b].x * 10, y2: nodes[b].y * 5 };
            return <g key={index} className="wire" role="button" tabIndex={0} aria-label={`${nodes[a].name} to ${nodes[b].name}`} aria-pressed={links[index]} onClick={toggle} onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(); }
            }}>
              <line {...coordinates} stroke={links[index] ? '#5289a6' : '#e45d68'} strokeWidth="3" strokeDasharray={links[index] ? '7 8' : '3 7'} />
              <line {...coordinates} stroke="transparent" strokeWidth="30" />
            </g>;
          })}
          {active && arp && [1, 2].map(host => {
            if (!links[6 + host] || (sim.hop !== 4 && !links[6])) return null;
            const replying = sim.phase === 'arp-reply';
            if ((replying || sim.lanMode === 'router') && host !== sim.destination) return null;
            const lan = nodes[6];
            const endpoint = nodes[6 + host];
            const progress = replying ? 1 - pulseProgress : pulseProgress;
            return <circle key={host} cx={(lan.x + (endpoint.x - lan.x) * progress) * 10}
              cy={(lan.y + (endpoint.y - lan.y) * progress) * 5} r="7"
              fill={replying ? '#74f09e' : '#ffdc65'} pointerEvents="none" />;
          })}
        </svg>
        {nodes.map((node, index) => {
          if (node.id === 'relay' && serverMtu === 1500) return null;
          const address = index === 7 || index === 8 ? destinationInfo(index - 6, lanMode).ip.join('.') : node.ip;
          return <button key={node.id} onClick={() => setSelected(node)} className={`node ${selected?.id === node.id ? 'selected' : ''}`} style={{ left: `${node.x}%`, top: `${node.y}%` }}>
            <span className="nodeicon">{node.icon}</span>
            <strong>{node.id === 'lan' ? lanName : node.name}</strong>
            <small>{address || (node.id === 'relay' ? '28 B exit MTU' : node.id === 'lan' && lanMode === 'router' ? 'Layer 3' : 'Layer 2')}</small>
          </button>;
        })}
        {active && !sim.fragments && sim.phase !== 'retry-wait' && !arp && (
          (hubRepeat ? [1, 2].filter(host => links[6 + host]) : [null]).map(host => {
            const endpoint = host ? nodes[6 + host] : null;
            const packetX = endpoint ? from.x + (endpoint.x - from.x) * pulseProgress : x;
            const packetY = endpoint ? from.y + (endpoint.y - from.y) * pulseProgress : y;
            return <button key={host ?? 'packet'} className={`packet ${sim.dirty ? 'corrupt' : ''}`}
              style={{ left: `${packetX}%`, top: `${packetY}%` }}
              title={endpoint ? `Repeated frame toward ${endpoint.name} · Pause and inspect` : 'Pause and inspect packet'}
              onClick={() => { setSim(state => ({ ...state, status: 'paused' })); setDetail('packet'); }}>
              ◆
            </button>;
          })
        )}
        {sim.phase === 'fragment-transit' && sim.fragments.map((piece, index) => {
          if (piece.leg === piece.path.length) return null;
          const edge = piece.path[piece.leg];
          const [a, b] = labLinks[edge].map(node => nodes[node]);
          const queue = sim.fragments.slice(0, index).filter(other => other.path[other.leg] === edge).length;
          const travel = Math.max(0, pulseProgress - queue * .12);
          const size = piece.label.includes('.') ? 15 : 19;
          return <button key={piece.label} className="packet fragment-marker"
            style={{ left: `${a.x + (b.x - a.x) * travel}%`, top: `${a.y + (b.y - a.y) * travel}%`, width: size, height: size }}
            title={`Fragment ${piece.label} · ${piece.length} IPv4 bytes`}
            aria-pressed={selectedFragment?.label === piece.label}
            onClick={() => {
              setSelectedFragment(piece);
              setSim(state => ({ ...state, status: 'paused' }));
            }}>{piece.label}</button>;
        })}
      </div><div className="canvasfoot"><span>● LIVE TOPOLOGY</span><span>Click the glowing packet to inspect</span></div></div>
      <div className="timeline"><div><span className="eyebrow">TRANSMISSION</span><strong>{sim.status === 'idle' ? 'Ready when you are' : `${from.name} → ${to.name}`}</strong><small>Attempt {sim.attempt} · TTL {ttl}</small></div><div className="controls">{!active ? <><button className="primary" onClick={send}>▶ Send packet</button><button onClick={() => startPacket('paused')}>Start paused</button><button className="edit-bits" onClick={editBits}>Edit bits</button></> : <><button className="primary" onClick={() => setSim(s => ({ ...s, status: s.status === 'playing' ? 'paused' : 'playing' }))}>{sim.status === 'playing' ? 'Ⅱ Pause' : '▶ Resume'}</button><button disabled={sim.status !== 'paused'} onClick={() => setSim(s => { let next = nextEvent({ ...s, status: 'playing' }, links); return next.status === 'playing' ? { ...next, status: 'paused' } : next; })}>Step event →</button></>}<select value={speed} onChange={e => setSpeed(Number(e.target.value))} aria-label="Simulation speed"><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select></div></div>
      {sim.fragments && <FragmentDelivery sim={sim} selected={selectedFragment} onSelect={setSelectedFragment} />}
      {selected?.id === 'router' && <section className="card">
        <h3>Router table · {target.name} {target.ip.join('.')}</h3>
        <p>Toggle a branch link to update the table. The backup route to the subnet goes through the firewall and reaches Subnet Router from the other side.</p>
        <table>
          <thead><tr><th>Next hop</th><th>Link cost</th><th>Route</th></tr></thead>
          <tbody>{routes.map(route => <tr key={String(route.alternate)}>
            <td>{route.alternate ? 'Backup gateway' : 'Subnet Router'}</td>
            <td>{Number.isFinite(route.distance) ? route.distance : 'Unreachable'}</td>
            <td>{route === best ? 'Selected' : '—'}</td>
          </tr>)}</tbody>
        </table>
        <p>Teaching model with immediate updates on two fixed branches.</p>
      </section>}
      {active && arp && <p>{sim.phase === 'arp-reply'
        ? 'Green pulse · The matching host replies. Other hosts stay silent.'
        : sim.lanMode === 'router'
          ? 'Yellow pulse · ARP on the selected router interface.'
          : 'Yellow pulses · ARP broadcast to both connected hosts.'}</p>}
      {active && hubRepeat && <p>Matching diamonds · The hub repeats the same frame on both connected ports. Only the host with the matching MAC accepts it.</p>}
      {localRoutes.length > 0 && <section className="card">
        <h3>{selected.id === 'lan' ? lanName : selected.name} routing table</h3>
        <table>
          <thead><tr><th>Destination or link</th><th>Next hop</th><th>Status</th></tr></thead>
          <tbody>{localRoutes.map(route => <tr key={route.prefix}>
            <td>{route.prefix}</td>
            <td>{route.next}</td>
            <td>{route.directLink ? (route.up ? 'Link up' : 'Link down') : (route.up ? 'Available' : 'Unavailable')}</td>
          </tr>)}</tbody>
        </table>
      </section>}
      {selected?.id === 'firewall' && <section className="card">
        <h3>Network edge</h3>
        <div className="choices">
          <button type="button" aria-pressed={edgeView === 'firewall'} onClick={() => setEdgeView('firewall')}>Firewall</button>
          <button type="button" aria-pressed={edgeView === 'proxy'} onClick={() => setEdgeView('proxy')}>Proxy</button>
        </div>
        {edgeView === 'firewall' ? <p>A routed firewall forwards IP packets and can enforce traffic rules. A front-end firewall protects the public-facing side. A back-end firewall protects internal services or data. These describe placement. The lab allows its demonstration traffic.</p>
          : <p>A forward proxy makes requests for clients. A reverse proxy receives requests on behalf of servers. This is an information view. The device continues to use routed firewall behavior in the lab.</p>}
      </section>}
      <PacketInspector sim={sim} onFlip={flip} onStep={stepPaused} onEditBits={active ? () => setSim(s => ({ ...s, status: 'paused' })) : editBits} /><div className="eventlog"><span className="eyebrow">EVENT LOG</span>{sim.events.map((event, i) => <div key={i}><span>{String(sim.events.length - i).padStart(2, '0')}</span>{event}</div>)}</div>
    </section><aside className="panel"><div className="panelhead"><span className="eyebrow">02 / EXPLORE</span><h2>Simulation lab</h2><p>Small network, big questions.</p></div>
      <div className="section"><label>TRANSPORT PROTOCOL</label><div className="choices">{['TCP', 'UDP'].map(p => <button disabled={active} className={protocol === p ? 'chosen' : ''} onClick={() => setProtocol(p)} key={p}>{p}</button>)}</div><p>{protocol === 'TCP' ? 'Reliable delivery, with a simplified retry after corruption.' : 'Connectionless delivery; a damaged frame is discarded.'}</p><label htmlFor="payload">MESSAGE · UP TO 32 UTF-8 BYTES</label><input id="payload" value={message} maxLength={32} disabled={active} onChange={e => setMessage(e.target.value)} /></div>
      <div className="section">
        <label htmlFor="destination">DESTINATION</label>
        <select id="destination" value={destination} disabled={active} onChange={event => setDestination(Number(event.target.value))}>
          {destinations.map((entry, index) => <option key={entry.name} value={index}>{entry.name} · {destinationInfo(index, lanMode).ip.join('.')}</option>)}
        </select>
        <label htmlFor="lan-device">SUBNET DEVICE</label>
        <select id="lan-device" value={lanMode} disabled={active} onChange={event => setLanMode(event.target.value)}>
          <option value="switch">Switch</option>
          <option value="hub">Hub</option>
          <option value="router">Router</option>
        </select>
        <label htmlFor="server-mtu">FIREWALL → SERVER MTU</label>
        <select id="server-mtu" value={serverMtu} disabled={active} onChange={event => setServerMtu(Number(event.target.value))}>
          {[1500, 68, 52, 44, 36, 28].map(mtu => <option key={mtu} value={mtu}>{mtu} bytes</option>)}
        </select>
        <p>Lab MTUs enable fragmentation and reveal a parallel relay path. The relay can split pieces again at its 28-byte exit.</p>
      </div>
      <div className="section"><label>INSPECTION LEVEL</label><div className="choices">{['network', 'packet', 'bits'].map(d => <button key={d} onClick={() => d === 'bits' && !active ? editBits() : setDetail(d)} className={detail === d ? 'chosen' : ''}>{d}</button>)}</div>
      {detail === 'network' ? <div className="card"><span className="eyebrow">{selected ? 'SELECTED DEVICE' : 'HOW TO EXPLORE'}</span><h3>{selected ? selected.name : 'Start a transmission'}</h3><p>{selected ? `${selected.ip || 'Forwards frames within the local network.'}` : 'Send a packet, then pause or click it. Switch to packet or bits to look inside.'}</p><p>Click a dotted connection to toggle it on or off—even during a run.</p></div> : <div className="card"><h3>Inspect actual packet bytes</h3><p>The packet structure below the network shows each header field and its exact bits. Select a field, pause on a link, and change a bit to see which checks fail.</p><p>Use Step event to watch headers added at the source, replaced at routers, and removed at the destination.</p></div>}
      </div><div className="note"><b>A model, not the whole internet.</b> Ethernet II, fixed 20-byte IPv4 headers, and UDP or fixed 20-byte TCP headers are serialized. Checksums use those bytes. TCP represents data in an assumed established connection with one simplified retry; no handshake, TLS, DNS, ARP, fragmentation or physical signalling is simulated. Port 9000 carries a plain demonstration message. No real network traffic is sent.</div></aside></div>
  </main>;
}



