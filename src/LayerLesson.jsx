import { useState } from 'react';
import { checks, inspectChecks } from './packets.js';

const hex = (value, width) => `0x${value.toString(16).padStart(width, '0')}`;

function LinkCheck({ sim, onStep }) {
  const live = inspectChecks(sim.frame);
  const showRejected = sim.rejectedFcs && !sim.dirty;
  const audit = showRejected ? sim.rejectedFcs : live;
  const match = audit.received === audit.calculated;
  const waiting = sim.phase === 'retry-wait';
  const canStep = sim.status === 'paused' && (sim.phase === 'wire' || waiting);
  return <section>
    <h3>Ethernet frame check</h3>
    <p>Compare the CRC carried in the trailer with the CRC calculated from the received frame bytes.</p>
    <div className="check-row" aria-live="polite">
      <span>Carried FCS <code>{hex(audit.received, 8)}</code></span>
      <span>Calculated CRC <code>{hex(audit.calculated, 8)}</code></span>
      <span className={match ? 'check-good' : 'check-bad'}>{match ? 'Match' : 'Mismatch'}</span>
    </div>
    <p>{sim.rejectedFcs && (showRejected || waiting || sim.status === 'dropped') ? (waiting ? 'Receiver discarded the frame. TCP is waiting for its acknowledgment timeout.'
      : sim.attempt > 1 ? 'The original frame was discarded. TCP sent a fresh copy.'
        : 'Receiver discarded the frame.') : 'This comparison previews what the receiver will check on an intact link.'}</p>
    {canStep && <div className="controls"><button type="button" onClick={onStep}>{waiting ? 'Step through TCP timeout' : 'Run receiving check'}</button></div>}
    <p>Ethernet FCS detects corruption. The receiver drops a bad frame. Recovery, when available, comes from a separate mechanism such as TCP retransmission.</p>
    <details><summary>ARP on the local link</summary>
      <p>ARP finds the MAC address for a next-hop IP. Try sending to Host A or Host B to see the subnet broadcast and reply.</p>
    </details>
  </section>;
}

const explanations = {
  presentation: 'Applications can encode, compress, or encrypt data. This lab encodes the message as UTF-8.',
  session: 'Session logic keeps a conversation going across exchanges. The lab does not model a separate session protocol.',
  ip: 'A router chooses a next hop and decrements TTL when it forwards the packet. A broken link does not make TTL count down.',
  physical: 'A physical link carries bits as signals. Toggle a wire to interrupt delivery. The lab does not simulate the signal waveform.',
};

export default function LayerLesson({ layer, sim, onStep }) {
  const [method, setMethod] = useState('GET');
  if (layer === 'application') {
    return <div>
      <p>Try an HTTP request in this separate application example.</p>
      <div className="choices">
        {['GET', 'POST'].map(option => (
          <button key={option} type="button" aria-pressed={method === option} onClick={() => setMethod(option)}>{option}</button>
        ))}
      </div>
      <p><code>{method} /notes</code> → {method === 'GET' ? '200 OK · Server returns notes' : '201 Created · Server creates a note from the request body'}</p>
    </div>;
  }
  if (layer === 'ethernet') {
    return <LinkCheck sim={sim} onStep={onStep} />;
  }
  if (layer === 'transport') {
    const valid = checks(sim.frame);
    const result = inspectChecks(sim.frame).transportResult;
    return <div>
      <h3>{sim.protocol} checksum</h3>
      <p>The destination checks the transport header and data, plus selected IP fields such as the source and destination addresses.</p>
      <div className="check-row"><span className={valid.transport ? 'check-good' : 'check-bad'}>
        Stored bytes produce <code>{hex(result, 4)}</code> · {valid.transport ? 'pass' : 'fail'} · expected <code>0x0000</code>
      </span></div>
      {!valid.ethernet && <p>Diagnostic preview only. The frame fails Ethernet FCS first, so its contents never reach the transport receiver.</p>}
      <p>{sim.protocol === 'TCP'
        ? 'TCP uses acknowledgments to track delivery. When the sender times out waiting for one, it can retransmit the original data. This lab models one retry.'
        : 'UDP detects corruption with its checksum in this lab. It has no acknowledgment or retransmission mechanism, so recovery depends on the application.'}</p>
    </div>;
  }
  return <p>{explanations[layer]}</p>;
}
