---
title: Long Fixture Article
date: 2020-03-17
tags: [Red Team, Fixture]
summary: Exercises every element and table of contents rule.
cover:
  src: /og-default.png
  alt: Fixture cover
---

Opening paragraph with `inline code` and enough words to wrap onto a second line in the reading column on a wide screen.

## Address plan

| VLAN | Name | Subnet | Purpose |
| --- | --- | --- | --- |
| 10 | `mgmt` | `10.10.10.0/24` | Switch, firewall, and hypervisor management |
| 20 | `trusted` | `10.10.20.0/24` | Everyday devices |

### Why separate

Filler paragraph. Filler paragraph. Filler paragraph. Filler paragraph.

### Trunk ports

Filler paragraph.

#### Native VLAN

Filler paragraph.

## Firewall policy

1. First item.
2. Second item.
   - Nested item.

> A quoted remark.

### Expressing it

```bash
sudo nft 'add rule inet fw forward iifname "vlan40" oifname "vlan30" ct state new,established,related counter log prefix "very-long-line " accept'
echo second line
```

### Common mistakes

Filler paragraph. Filler paragraph.

## Verifying isolation

Filler paragraph.

### Reachability

```bash
ping -c 3 10.10.10.10
```

### Reading the log

#### On the router

```bash
journalctl -k
```

## Next steps

Closing paragraph.
