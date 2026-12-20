import { checksum, read16 } from './packets.js';

const headerSize = 20;
const ipStart = 14;

export function maxFragments(frame) {
  return Math.ceil((read16(frame, ipStart + 2) - headerSize) / 8);
}

export function reassembleFragments(fragments) {
  return [...fragments].sort((a, b) => a.offset - b.offset).flatMap(fragment => fragment.bytes);
}

export function fragmentDatagram(frame, count) {
  if (!Number.isInteger(count) || count < 2 || count > maxFragments(frame)) {
    throw new RangeError('Fragment count does not fit the IPv4 payload.');
  }
  const data = frame.slice(ipStart + headerSize, ipStart + read16(frame, ipStart + 2));
  const chunkSize = 8 * Math.floor((data.length - 1) / (8 * count)) || 8;
  return splitDatagram(frame, count, chunkSize);
}

export function fragmentForMtu(frame, mtu) {
  const total = read16(frame, ipStart + 2);
  if (total <= mtu) return [];
  const chunkSize = 8 * Math.floor((mtu - headerSize) / 8);
  if (chunkSize <= 0) throw new RangeError('MTU must fit a header and eight bytes of payload.');
  const count = 1 + Math.ceil((total - mtu) / chunkSize);
  return splitDatagram(frame, count, chunkSize);
}

function splitDatagram(frame, count, chunkSize) {
  const header = frame.slice(ipStart, ipStart + headerSize);
  const data = frame.slice(ipStart + headerSize, ipStart + read16(frame, ipStart + 2));
  return splitPayload(header, data, count, chunkSize);
}

export function forwardFragment(fragment, mtu) {
  const header = [...fragment.header];
  header[8]--;
  const chunkSize = 8 * Math.floor((mtu - headerSize) / 8);
  const count = fragment.length <= mtu ? 1 : 1 + Math.ceil((fragment.length - mtu) / chunkSize);
  return splitPayload(header, fragment.bytes, count, chunkSize, fragment.offset, fragment.more);
}

function splitPayload(header, data, count, chunkSize, base = 0, moreAfter = false) {
  return Array.from({ length: count }, (_, index) => {
    const start = index * chunkSize;
    const hasNext = index < count - 1;
    const more = hasNext || moreAfter;
    const bytes = data.slice(start, hasNext ? start + chunkSize : undefined);
    const fragmentHeader = [...header];
    const length = headerSize + bytes.length;
    const offset = base + start / 8;
    fragmentHeader[2] = length >> 8;
    fragmentHeader[3] = length & 255;
    fragmentHeader[6] = (more ? 0x20 : 0) | (offset >> 8);
    fragmentHeader[7] = offset & 255;
    fragmentHeader[10] = fragmentHeader[11] = 0;
    const check = checksum(fragmentHeader);
    fragmentHeader[10] = check >> 8;
    fragmentHeader[11] = check & 255;
    return { offset, more, length, bytes, header: fragmentHeader };
  });
}
