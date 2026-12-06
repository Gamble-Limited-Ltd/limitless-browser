// @ts-check
// Prod relay config must keep refusing non-global destinations; the test-only fixture config may allow only the fixture subnet.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', '..', p), 'utf8');
const key = (toml, k) => (toml.match(new RegExp(`^${k}\\s*=\\s*(\\S+)`, 'm')) || [])[1];

test('prod relay config.toml still has allow_non_global = false and no host overrides', () => {
  const prod = read('deploy/relay/config.toml');
  expect(key(prod, 'allow_non_global')).toBe('false');
  expect(prod).not.toMatch(/^allow_hosts\s*=/m);
  expect(read('deploy/relay/Dockerfile')).toContain('COPY config.toml /etc/epoxy/config.toml');
  // The rehearsal override must be opt-in (speed run) and never referenced from the prod compose file.
  expect(read('deploy/docker-compose.yml')).not.toContain('relay-fixtures');
});

test('fixture relay config allows non-global but blocks every private literal except 10.89.85.0/24', () => {
  const t = read('deploy/rehearsal/relay-fixtures.toml');
  expect(key(t, 'allow_non_global')).toBe('true');
  const rx = [...t.matchAll(/^\s*'(\^[^']+)',?$/gm)].map((m) => new RegExp(m[1]));
  expect(rx.length).toBeGreaterThan(4);
  const blocked = (h) => rx.some((r) => r.test(h));
  for (const h of ['127.0.0.1', '0.0.0.0', '169.254.169.254', '192.168.1.1', '172.16.0.1', '172.31.255.1', '100.64.0.1',
    '10.0.0.1', '10.88.80.1', '10.89.80.1', '10.89.84.5', '10.89.86.1', '10.89.0.1', '10.90.85.10', '10.1.1.59']) {
    expect(blocked(h), h).toBe(true);
  }
  for (const h of ['10.89.85.10', '10.89.85.1', '10.89.85.254', '1.1.1.1', '93.184.216.34', '172.32.0.1', 'example.com']) {
    expect(blocked(h), h).toBe(false);
  }
});

test('0.3.0: relay and dns are compose profile relay, the gate does not require the relay, the network stays', () => {
  const c = read('deploy/docker-compose.yml');
  const svc = (n) => (c.match(new RegExp(`^  ${n}:\\n([\\s\\S]*?)(?=^  \\w|^networks:)`, 'm')) || [])[1] || '';
  expect(svc('relay')).toMatch(/profiles: \["relay"\]/);
  expect(svc('dns')).toMatch(/profiles: \["relay"\]/);
  expect(svc('lbgate')).toMatch(/relay:\n\s+condition: service_started\n\s+required: false/);
  expect(svc('lbgate')).toContain('RELAY_URL: ws://relay:4000/');
  expect(svc('lbgate')).toContain('lb_relay');
  expect(svc('web')).not.toContain('profiles');
});

test('0.3.0: prod nginx answers 410 on /wisp/ unless WISP_RELAY=1 (rehearsal only)', () => {
  expect(read('deploy/web/nginx.conf')).toMatch(/location \^~ \/wisp\/ \{\n\s+include \/tmp\/wisp\.conf;/);
  expect(read('deploy/web/wisp.sh')).toContain("echo 'return 410;'");
  expect(read('deploy/web/Dockerfile')).toContain('41-wisp.sh');
  expect(read('deploy/docker-compose.yml')).not.toContain('WISP_RELAY');
  expect(read('deploy/rehearsal/docker-compose.rehearsal.yml')).toContain('WISP_RELAY: "1"');
});

test('VPS relay nginx: HTTP/2 on the relay host, per-address limits sized for a shared school address (SV-12)', () => {
  const t = read('deploy/relay-vps/site.conf.template');
  const main = t.split(/^server \{/m)[1];
  expect(main).toMatch(/^\s*http2 on;/m);
  const lim = (loc) => Number((main.split(`location ^~ ${loc}`)[1].match(/limit_conn perip (\d+);/) || [])[1]);
  expect(lim('/wisp/')).toBeGreaterThanOrEqual(512);
  expect(lim('/i/')).toBeGreaterThanOrEqual(256);
  expect(lim('/p/')).toBeGreaterThanOrEqual(256);
  expect(main).toMatch(/location \^~ \/p\/ \{[^}]*set \$imglane http:\/\/imglane:8080;/);
});

test('VPS relay: CPU shares instead of a hard cap, DNS cache serves stale and warms the school site list (SV-12 rest)', () => {
  const c = read('deploy/relay-vps/docker-compose.yml');
  const relay = c.split(/^  relay:$/m)[1].split(/^  \w+:$/m)[0];
  expect(relay).not.toMatch(/^\s*cpus:/m);
  expect(relay).toMatch(/^\s*cpu_shares: \d+/m);
  const u = read('deploy/dns/unbound.conf');
  expect(u).toMatch(/^\s*serve-expired: yes/m);
  expect(u).toMatch(/^\s*serve-expired-client-timeout: \d+/m);
  const d = read('deploy/dns/Dockerfile');
  expect(d).toMatch(/warm\.sh/);
  const hosts = read('deploy/dns/warm-hosts.txt').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  expect(hosts.length).toBeGreaterThanOrEqual(30);
  for (const h of hosts) expect(h).toMatch(/^[a-z0-9.-]+\.[a-z]{2,}$/);
  const w = read('deploy/dns/warm.sh');
  expect(w).toMatch(/exec unbound -d/);
});
