import { useState } from 'react';
import { fragmentDatagram, maxFragments, reassembleFragments } from './fragmentation.js';

export default function FragmentationLesson({ frame }) {
  const [requested, setRequested] = useState(2);
  const [arrived, setArrived] = useState(0);
  const max = maxFragments(frame);
  const count = Math.min(requested, max);
  const fragments = max >= 2 ? fragmentDatagram(frame, count) : [];
  const complete = arrived >= count && fragments.length > 0;
  const joined = complete ? reassembleFragments(fragments) : [];

  return <section className="card">
    <h3>Try IPv4 fragmentation</h3>
    <p>The count controls this exercise. Fragment Offset records where each piece belongs in units of eight bytes. The exercise clears Don't Fragment on its copy and uses the packet's original bytes.</p>
    {max < 2 ? <p>This IP payload needs more than eight bytes to split. Try a longer message.</p> : <>
      <label htmlFor="fragment-count">Fragment count</label>
      <select id="fragment-count" value={count} onChange={event => {
        setRequested(Number(event.target.value));
        setArrived(0);
      }}>
        {Array.from({ length: max - 1 }, (_, i) => <option key={i + 2}>{i + 2}</option>)}
      </select>
      <p>Shared identification <code>0x{fragments[0].header.slice(4, 6).map(byte => byte.toString(16).padStart(2, '0')).join('')}</code>. Each piece carries its own IPv4 header.</p>
      <table>
        <thead><tr><th>Piece</th><th>Offset</th><th>IP data</th><th>More fragments</th><th>Destination</th></tr></thead>
        <tbody>{fragments.map((fragment, index) => <tr key={fragment.offset}>
          <td>{index + 1}</td><td>{fragment.offset} ({fragment.offset * 8} B)</td>
          <td>{fragment.bytes.length} B</td><td>{fragment.more ? '1' : '0'}</td>
          <td>{index < arrived ? 'Received' : 'Waiting'}</td>
        </tr>)}</tbody>
      </table>
      <div className="controls">
        <button type="button" onClick={() => setArrived(complete ? 0 : arrived + 1)}>
          {complete ? 'Replay' : 'Deliver next fragment'}
        </button>
      </div>
      <p aria-live="polite">{complete ? `Reassembled ${joined.length} IP payload bytes in offset order. The destination can now pass the data to TCP or UDP.` : `Destination has ${arrived} of ${count} fragments.`}</p>
    </>}
    <p>This exercise shows reassembly in the inspector. The topology run uses the original frame.</p>
  </section>;
}
