---
title: Building a Small Purple Team Loop
date: 2026-10
tags: [Red Team, Blue Team, Detection]
summary: Pair each offensive exercise with a detection you can test, so every lab session leaves behind something reusable.
cover:
  src: /covers/purple-team-loop.png
  alt: A loop connecting the stages attack, observe, detect, and retest
---

Running a tool teaches you the tool. Running it while watching the logs teaches you the network.

## Scope first

Only test systems you own or have written permission to test. Keep targets in an isolated segment with no route to anything else.

## The loop

### Attack

Pick one technique and run it once, noting the start time.

```bash
sudo nmap -sS -p 1-1024 10.10.30.15
```

### Observe

Look for the trace on the sensor before deciding what to alert on.

#### Network evidence

A SYN scan shows many short connection attempts from one source to many ports.

#### Host evidence

The target's own logs may show nothing, because no connection completes.

### Detect

Write the simplest rule that would have caught it.

```text
source sends SYN packets to > 20 distinct destination ports
on one host within 10 seconds
```

### Retest

Run the same command again. Then run a slower one and see whether the rule still fires.

## Keeping notes

| Field | Example |
| --- | --- |
| Technique | TCP SYN scan |
| Evidence | Mirror port capture |
| Rule result | Fired on default timing, missed on slow timing |
