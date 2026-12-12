# Companion controller (remote)

A second window or a phone can press the projector's buttons. Everything stays
on your devices: there is no backend and no third-party relay.

## Using it

1. On the projector page press **Connect remote** (phone icon in the header).
2. **Same computer:** press _Open remote window_ and put that window on the
   laptop screen. It connects automatically (BroadcastChannel).
3. **Phone or tablet:** press _Show pairing code_, scan the QR code with the
   phone's camera app and open the link. The offer travels in the URL
   fragment (`#o=...`), which browsers never send to a server. The phone then
   shows an _answer_ QR code and text. Scan it with the laptop webcam
   (_Scan answer_, needs `BarcodeDetector`: Chrome/Edge/Android, not Firefox
   or Linux desktop Chrome) or paste the text and press _Connect_.

## Safety

- Every command is one discrete button press. There is no dragging or
  streaming command, so the projection never moves on its own.
- Commands older than 3 s are dropped, duplicates are ignored, nudges are
  limited to 50 mm, and movement is refused while calibrating, zoomed out or
  magnified (like the header buttons).
- _Allow commands from remotes_ on the projector turns all of it off.
- Pinch-zoom on the phone only magnifies the phone's picture.

## Limitations

- WebRTC uses **host candidates only** (no STUN/TURN), so both devices must be
  on the same LAN and the network must allow device-to-device traffic. Guest
  Wi-Fi and "client isolation" block it. Browsers may advertise mDNS `.local`
  names instead of IP addresses; these need multicast DNS on the network.
- The phone must be able to load the web app page (online once so it can be
  installed/cached, or served from your own network). The pairing itself
  needs no internet.
- A connection is not remembered: pair again after reloading.
- The picture is a snapshot of the mat (pattern through the local transform
  plus measure lines), refreshed on change and every 2 s, not the
  keystone-corrected projector output. SVG snapshots are best effort.

## Protocol

`app/_lib/remote-protocol.ts` (version 1) defines the JSON messages
(`hello`, `cmd`, `ack`, `state`, `thumb`, ...), their validation and the compact
`PP1.o.` / `PP1.a.` pairing codes. `app/_lib/remote-transport.ts` has the two
transports; `app/_lib/qr.ts` the QR encoder.
