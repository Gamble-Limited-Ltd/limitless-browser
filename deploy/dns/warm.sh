#!/bin/sh
# SV-12: keep the school site list in the cache so the first visit of the day skips a 20 to 60 ms upstream lookup.
(
  sleep 5
  while :; do
    grep -v '^#' /etc/unbound/warm-hosts.txt | while read -r h; do [ -n "$h" ] && nslookup -timeout=2 "$h" 127.0.0.1 >/dev/null 2>&1; done
    sleep 1200
  done
) &
exec unbound -d -c /etc/unbound/unbound.conf
