# Collaboration Handoff

Append a dated entry after each work session. Include owner, roadmap item, changed files, verification, assumptions, and unresolved questions.

**Canonical local project folder:** `C:\Users\Anvitha\Documents\ChatGPT\Network Simulation`. All contributors and agents must work from this exact repository root. `A:\Network-Simulator` is a synchronized fallback only, not an editing location.

## 2026-11-15 — Codex

- Added collaboration roles, conflict boundaries, and the staged roadmap.
- Confirmed the existing production build succeeds.
- Current app is one fixed five-device route with simplified TCP/UDP behavior, link toggling, pause/step, payload bit edits, and zoom that only scales the canvas.
- Important next split: pure simulation logic/tests for Copilot; semantic zoom/presentation for Antigravity; integration and correctness remain with Codex.

## 2026-11-15 — Antigravity

- **Roadmap item:** Milestone 0 — Semantic zoom states (`REVIEW — ANTIGRAVITY`).
- **Changed files:**
  - `src/NetworkSimulator.jsx`: Implemented semantic zoom tiers (`topology` at 100%, `layers` at 125%–150%, `bits` at 175%–200%) with bidirectional synchronization to the sidebar inspection tabs, dynamic camera centering (`transform-origin`) focused on the active packet or selected node, inline protocol layer encapsulation capsules on the wire, and interactive raw wire bitstream HUD for flipping bits directly on the canvas without altering simulation logic.
  - `src/lab.css`: Added styles for the tier selection pill bar, stepper controls, node layer badges, hardware/MAC badges, wire protocol annotations, packet encapsulation capsules, and canvas bitstream buttons.
  - `ROADMAP.md`: Marked Milestone 0 Antigravity item as `REVIEW — ANTIGRAVITY`.
  - `HANDOFF.md`: Recorded changes, verification, and integration notes.
- **Verification:**
  - `npm run build`: Production build completed successfully with Vite (`dist/assets/index-B0fqAh5F.js`, 0 errors).
  - `npm run lint`: ESLint flat config completed cleanly across all files with 0 warnings and 0 errors.
  - Preserved simulation engine integrity: discrete-event state transitions (`advance`), links, TCP retry, and packet payload schemas were left untouched for Copilot and Codex.
- **Assumptions:**
  - Zoom levels map to semantic detail tiers: 100% = macro topology, 125%–150% = protocol layers, 175%–200% = bytes and raw wire bits.
  - The canvas camera anchors on the active packet's interpolated position or selected device when zoomed in so learners don't lose sight of the transmission.
  - Clicking on the canvas bitstream in paused mode dispatches `flip` directly so the existing payload integrity check and TCP retry behavior are visually immediate.
- **Handoff notes for Codex & Copilot:**
  - Copilot can extract `advance` and packet helpers into `src/sim/` without merge conflicts; presentation logic in `NetworkSimulator.jsx` only consumes simulation state (`sim.hop`, `sim.progress`, `sim.dirty`, `sim.data`, `sim.original`, `links`, `protocol`).

## 2026-11-15 — User clarification recorded by Codex

- The desired bit-level view includes the whole IPv4 datagram header, not just payload bytes. The supplied IPv4 header diagram is a structural reference for field widths and layout, not a required visual style.
- Learners should edit both field values and individual header bits and observe routing, validation, TTL, checksum, and reply consequences. A simulated attacker endpoint should allow a destination-address redirection experiment inside the local topology.
- The current five-byte canvas HUD is only a payload preview and must not be presented as the full wire bitstream. Future UI and engine work should distinguish raw corruption from packet reconstruction and explain what access an attacker would need to make an edit in transit.
- **Follow-up review adjustments (Codex feedback):**
  - Updated the on-canvas bitstream HUD label from "WIRE BITSTREAM" to `PAYLOAD BITS (FIRST 5 BYTES)` to clearly indicate it represents the initial payload slice rather than full wire serialization.
  - Standardized the layer-view wire label to consistent link framing (`Ethernet Frame`) rather than mislabeling links as "IPv4 Datagram" (which is accurately represented inside the packet's encapsulation capsule).
  - Re-verified with clean `npm run build` and `npm run lint`.

## 2026-12-15 — Codex workspace consolidation

- Promoted `C:\Users\Anvitha\Documents\ChatGPT\Network Simulation` to the canonical Git checkout and synchronized it with GitHub `main`.
- Marked `A:\Network-Simulator` as a synchronized fallback so future contributors do not split work between drives.
- Preserved the A: drive's pre-consolidation work on branch `backup/a-drive-before-canonical-sync-20261215` and in a named Git stash.
- The two earlier nested C: checkouts were moved into a dated sibling archive rather than deleted.
- Future work, verification, commits, and pushes must start from the canonical C: path above.

## 2026-12-15 — Antigravity (OSI layer color & state visualization port)

- **Changed files:**
  - `src/PacketInspector.jsx`: Ported the dynamic 7-layer OSI strip (`OSI_LAYERS`, `getLayerStates(phase)`), nested `.packet-nesting` wrapper headers with layer tags (`L2 · Data Link`, `L3 · Network`, `L4 · Transport`, `L7 · Application`) and phase-based status badges (`+ Added`, `↻ Updated (TTL −1)`, `● Transmitting`, `✕ Opened`, `✓ Delivered`), and `.field-group-head` layer tags from `A:\Network-Simulator`'s `stash@{0}`.
  - `src/lab.css`: Added `.osi-strip`, `.osi-pill`, `.wrapper-head`, `.layer-tag`, `.layer-badge`, `.absent-*`, and `.field-group-head` styles replacing the static `.osi-model` block.
  - `HANDOFF.md`: Recorded ported changes and verification.
- **Verification:**
  - `npm run build`: Passed (`dist/assets/index-DWJ5z997.css`, `dist/assets/index-PVg_vU_8.js`, 0 errors).
  - `npm run lint`: Passed (`eslint .`, 0 errors/warnings).
  - `node --test src/integrity.test.js src/packets.test.js`: 15/15 tests passed.
- **Assumptions:**
  - `L6 Presentation` and `L5 Session` remain explicitly marked as unmodeled (`—`) in this educational simulation, while `L7`, `L4`, `L3`, `L2`, and `L1` dynamically reflect the current `sim.phase`.

## 2026-12-15 — Codex (restore bit editing entry point)

- Added `prepareBitEditing()` to the packet state machine so the UI can deterministically build a complete frame and pause it on the wire.
- Added an **Edit bits** transmission control; choosing the **Bits** inspection level while idle also opens an immediately editable frame.
- Preserved the rule that bits can only be changed while a frame is paused in transit.
- Added a regression test covering the complete entry flow and a successful bit flip.
- Verification: 16/16 Node tests passed; `npm run lint` and `npm run build` passed.

## 2026-12-16 — Codex (IPv4 header preview)

- Added a hover, focus, and tap preview in `src/PacketInspector.jsx` and `src/ipv4-preview.css`.
- The diagram shares field offsets with the bit editor and displays the current frame bytes. The model continues to use a fixed 20-byte IPv4 header.

## Layer lessons and redundant routing

- `PacketInspector.jsx` and `LayerLesson.jsx` use the OSI strip as the lesson entry point and collapse packet fields into a disclosure.
- `NetworkSimulator.jsx` and `packets.js` add a backup gateway, a live router table, and a separate TCP retry step for link loss. Route costs converge immediately on the fixed topology.
- Added failover and timeout regression coverage in `packets.test.js`. Updated scope in `README.md`. ARP and HTTP are separate teaching examples.

## Selectable destinations and subnet

- Added a two-host subnet, destination picker, switch/hub toggle, and ARP request/reply pulses in `src/NetworkSimulator.jsx` and `src/packets.js`.
- ARP is modeled per delivery without a persistent cache. The switch learns the destination port from the reply. Hub mode visualizes signal repetition, with no collisions or shared-link timing model.
- Updated the bit editor controls in `src/PacketInspector.jsx` and layout in `src/ipv4-preview.css`. Bit changes remain simulated in-flight corruption.

## Visible error detection and recovery

- `LayerLesson.jsx` displays live Ethernet CRC comparison and transport checksum results. `PacketInspector.jsx` and `NetworkSimulator.jsx` let learners step the receiving check and timeout from the Data Link lesson.
- `packets.js` preserves the rejected CRC comparison and uses a distinct timeout before one TCP retry. Updated the retry regression in `packets.test.js`.

## Routed firewall and subnet failover

- Updated `NetworkSimulator.jsx` and `packets.js` to put the server behind a routed firewall and allow subnet failover through the backup gateway. Routing uses fixed candidate paths and immediate link updates.
- Added a Firewall/Proxy information toggle. The simulation continues to allow demonstration traffic and does not simulate proxy sessions or filtering policy.
- Updated `README.md` and added coverage for Host B failover and the extra TTL decrements in `packets.test.js`.

## LAN frame animation and routed LAN mode

- `NetworkSimulator.jsx` uses identical packet markers on hub ports and reserves the yellow and green pulses for ARP. Device selection also exposes the firewall and gateway routing tables.
- `packets.js` adds LAN Router mode with one fixed IPv4 network per host port and an additional TTL decrement. Transit neighbor MACs remain configured by the model. Host-facing ARP runs only on the selected interface. `packets.test.js` covers delivery for both routed hosts.

## Backup gateway upstream link status

- `packets.js` and `NetworkSimulator.jsx` display the direct link back to the main Router separately from downstream route availability. `packets.test.js` verifies that disconnecting this link leaves the server route available from the gateway.

## IPv4 fragmentation exercise

- `PacketInspector.jsx` opens an exercise from Flags or Fragment offset. `FragmentationLesson.jsx` steps through fragment arrival in the inspector.
- `fragmentation.js` splits the original IPv4 payload, clears DF and calculates fragment headers. The exercise leaves topology transmission on the existing unfragmented path.

## Link MTU and fragment transit

- `NetworkSimulator.jsx` adds a Firewall → Server MTU selector and numbered fragment markers. `packets.js` and `fragmentation.js` split at that hop and pass the reassembled payload to transport at the server.
- Lab MTUs can be deliberately small. A selected lab MTU clears DF for new server packets. Fragments travel in order, and the inspector retains the full datagram as its reference during fragment transit.
- `PacketInspector.jsx` keeps simulated bit editing on whole frames. `packets.test.js` covers the MTU split and delivery path.

## Multipath fragmentation

- `NetworkSimulator.jsx` and `ipv4-preview.css` enlarge the map and show concurrent fragment markers. `packets.js` and `fragmentation.js` add a direct path and a relay with a smaller outgoing MTU. Only the server reassembles the datagram. The lab assigns fragments to available paths in turn to make out-of-order delivery visible.
- `AGENTS.md` records the user's preference for grounding their ideas in real networking and teaching through resettable experiments.

## Fragment arrival and header inspection

- `packets.js` records the arrival round of each fragment. `FragmentDelivery.jsx` shows arrival order, occupied and missing byte ranges, and the selected fragment's IPv4 fields and bits.
- `NetworkSimulator.jsx` and `ipv4-preview.css` make fragment markers selectable. Map clicks pause the run for inspection. Pieces arriving in one simulation step share an arrival round.

