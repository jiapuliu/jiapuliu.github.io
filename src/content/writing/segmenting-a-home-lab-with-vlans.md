---
title: Segmenting a Home Lab with VLANs
date: 2026-12-18
tags: [VLAN, Firewall, Home Lab]
summary: A four-zone VLAN plan with a default-deny firewall policy, plus the checks that prove the isolation actually holds.
cover:
  src: /covers/vlan-segmentation.png
  alt: Diagram of one firewall feeding four separate network segments
---

A flat home network puts the vulnerable virtual machine you are practising on next to the laptop you do your banking on. Segmentation fixes that, and it is the cheapest control you can add to a lab.

## Address plan

Give each trust level its own VLAN and subnet. Matching the third octet to the VLAN ID makes packet captures easier to read.

| VLAN | Name | Subnet | Purpose |
| --- | --- | --- | --- |
| 10 | `mgmt` | `10.10.10.0/24` | Switch, firewall, and hypervisor management |
| 20 | `trusted` | `10.10.20.0/24` | Everyday devices |
| 30 | `lab` | `10.10.30.0/24` | Deliberately vulnerable targets |
| 40 | `attack` | `10.10.40.0/24` | Testing workstation |

### Why management is separate

Anything that can reach a management interface can rewrite the rules that isolate everything else. Allow it from one known host only.

### Trunk and access ports

The router and hypervisor links carry tagged frames. End devices get a single untagged VLAN.

#### Native VLAN

Set the native VLAN on trunks to an unused ID. Untagged frames then land nowhere useful.

## Firewall policy

Start from deny and add the flows you need. Rules are evaluated on the interface where traffic enters.

1. Block `lab` to every private range.
2. Allow `attack` to `lab`.
3. Allow `trusted` to the internet, but not to `lab` or `mgmt`.
4. Log every blocked packet from `lab`.

### Expressing it as nftables

The router here is a Linux host running `nftables`, where the same policy fits in one chain. Single quotes keep the shell away from the braces, semicolons, and double quotes.

```bash
sudo nft 'add table inet fw'
sudo nft 'add chain inet fw forward { type filter hook forward priority 0; policy drop; }'
sudo nft 'add rule inet fw forward ct state established,related accept'
sudo nft 'add rule inet fw forward iifname "vlan40" oifname "vlan30" accept'
sudo nft 'add rule inet fw forward iifname "vlan20" oifname "wan0" accept'
sudo nft 'add rule inet fw forward iifname "vlan30" log prefix "lab-drop " drop'
```

### Rules that look right but are not

A rule that permits `lab` to reach `any` also permits it to reach your trusted subnet. Name the outbound interface.

## Verifying isolation

A policy you have not tested is a guess. Run these from a host in the `lab` VLAN. The chain above filters forwarded traffic only; protect the router's own addresses with a separate `input` chain.

### Reachability

```bash
# A host in mgmt, not the router itself.
ping -c 3 -W 1 10.10.10.10
# One host in trusted.
nmap -Pn -p 22,443 10.10.20.15
```

`ping` should report 100% packet loss. `nmap` should list both ports as `filtered`: the router drops the probes silently, so no reply ever says the ports are open or closed.

### Reading the drop log

#### On the router

```bash
sudo journalctl -k --grep 'lab-drop' --since '10 minutes ago'
```

Each probe above should appear with its source and destination addresses. No log line means the packet took a path you did not expect.

## Next steps

Once the zones hold, mirror the `lab` trunk to a capture host so you can watch exercises from outside the machines involved.
