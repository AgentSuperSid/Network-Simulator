import { read16 } from './packets.js';

function FragmentHeader({ piece }) {
  const { header } = piece;
  const flags = read16(header, 6);
  const fields = [
    ['Version', header[0] >> 4, 4],
    ['Header length', header[0] & 15, 4, 'words'],
    ['DSCP', header[1] >> 2, 6],
    ['ECN', header[1] & 3, 2],
    ['Total length', read16(header, 2), 16, 'bytes'],
    ['Identification', read16(header, 4), 16],
    ['Flags (reserved, DF, MF)', flags >> 13, 3],
    ['Fragment offset', flags & 8191, 13, '× 8 bytes'],
    ['TTL', header[8], 8],
    ['Protocol', header[9], 8, header[9] === 6 ? '(TCP)' : '(UDP)'],
    ['Header checksum', read16(header, 10), 16],
    ...[12, 16].map(start => {
      const bytes = header.slice(start, start + 4);
      const number = bytes.reduce((value, byte) => value * 256 + byte, 0);
      return [start === 12 ? 'Source IP' : 'Destination IP', number, 32, '', bytes.join('.')];
    }),
  ];
  return <div className="ipv4-preview-scroll">
    <h4>Fragment #{piece.label} · IPv4 header</h4>
    <table>
      <thead><tr><th>Field</th><th>Value</th><th>Bits</th></tr></thead>
      <tbody>{fields.map(([name, value, width, unit, display]) => (
        <tr key={name}><th scope="row">{name}</th><td>{display ?? value} {unit}</td>
          <td><code>{value.toString(2).padStart(width, '0').replace(/(.{8})(?=.)/g, '$1 ')}</code></td></tr>
      ))}</tbody>
    </table>
  </div>;
}

export default function FragmentDelivery({ sim, selected, onSelect }) {
  const received = sim.fragments.filter(piece => piece.arrivalRound !== undefined);
  const arrival = [...received].sort((a, b) => a.arrivalRound - b.arrivalRound);
  const ordered = [...received].sort((a, b) => a.offset - b.offset);
  const total = read16(sim.frame, 16) - 20;
  let cursor = 0;
  const slots = [];
  for (const piece of ordered) {
    const start = piece.offset * 8;
    if (start > cursor) slots.push({ start: cursor, end: start });
    cursor = start + piece.bytes.length;
    slots.push({ start, end: cursor, piece });
  }
  if (cursor < total) slots.push({ start: cursor, end: total });
  const complete = sim.phase.startsWith('receive') || sim.phase === 'delivered';
  const inspected = sim.fragments.find(piece => piece.label === selected?.label) ?? selected;

  return <section className="card" aria-label="Fragment delivery">
    <h3>IPv4 fragment delivery</h3>
    <p>Arrival order: {arrival.length ? arrival.map(piece => `#${piece.label}`).join(' → ') : 'Waiting for the first fragment'}. Pieces that arrive in the same step share a round.</p>
    <div className="controls fragment-list">{sim.fragments.map(piece => (
      <button type="button" key={piece.label} aria-pressed={inspected?.label === piece.label} onClick={() => onSelect(piece)}>
        #{piece.label} · {piece.length} B · {piece.arrivalRound === undefined
          ? (sim.phase === 'fragment-transit' && sim.status !== 'dropped' ? 'In transit' : 'Not received')
          : `Arrived in round ${piece.arrivalRound}`}
      </button>
    ))}</div>
    <h4>{complete ? 'Reassembled IP payload' : 'Server buffer by byte offset'}</h4>
    <div className="check-row">{complete ? <span className="check-good">Bytes 0–{total - 1} · one complete payload</span> : slots.map(({ start, end, piece }) => (
      <span key={start} className={piece ? 'check-good' : 'check-bad'}>
        Bytes {start}–{end - 1} · {piece ? `#${piece.label}` : 'missing'}
      </span>
    ))}</div>
    <p aria-live="polite">{complete ? 'IPv4 joined the bytes and passed one complete payload to TCP or UDP.'
      : sim.phase === 'reassemble' ? 'All bytes received. The next event joins them before transport reads the payload.'
        : sim.status === 'dropped' || sim.phase === 'retry-wait'
          ? 'Some bytes never arrived. This datagram cannot be reassembled.'
          : 'IPv4 holds received bytes in the buffer while it waits for the missing ranges.'}</p>
    {inspected && <FragmentHeader piece={inspected} />}
  </section>;
}
