---
title: Reading a TCP Handshake in a Packet Capture
date: 2026-11-30
tags: [Packet Capture, Forensics]
summary: Capture the right traffic with tcpdump, then use flags and sequence numbers to tell an open port from a closed or filtered one.
cover:
  src: /covers/tcp-handshake.png
  alt: Sequence diagram of the SYN, SYN-ACK, and ACK packets between two hosts
---

Most network forensics starts with one question: did the connection happen? The first three packets usually answer it.

## Capturing

### Filter at the source

Write only what you need. A capture filter keeps files small and keeps unrelated traffic out of your evidence.

```bash
sudo tcpdump -i eth1 -nn -s 0 -w handshake.pcap 'host 10.10.30.15 and tcp port 22'
```

### Preserve the original

Hash the file before opening it, and work on a copy.

```bash
sha256sum handshake.pcap > handshake.pcap.sha256
cp handshake.pcap working.pcap
```

## The three packets

| Step | Flags | Meaning |
| --- | --- | --- |
| 1 | `SYN` | Client proposes an initial sequence number |
| 2 | `SYN, ACK` | Server accepts and proposes its own |
| 3 | `ACK` | Client confirms, and the connection is established |

### Sequence numbers

The acknowledgement number in step 2 is the client's initial sequence number plus one.

#### Relative numbering

Analysis tools usually show sequence numbers relative to the start of the stream. `tcpdump` does the same unless you pass `-S`.

## When it does not complete

- `SYN` answered by `RST, ACK`: the port is closed.
- Repeated `SYN` with no answer: something is filtering, or the host is down.
- `SYN, ACK` followed by `RST`: often a half-open port scan.

```bash
tcpdump -nn -r working.pcap 'tcp[tcpflags] & (tcp-syn|tcp-rst) != 0'
```

## What to record

Note the capture point, interface, filter, and time source. Without them a later reader cannot tell absent traffic from uncaptured traffic.
