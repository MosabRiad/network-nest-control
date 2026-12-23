# Current work

## First-use validity and batch 3 (23 December 2026)
- [x] Card validity starts at its first Accounting-Start; authoritative start/end saved to the second and retained across package edits and concurrent sync.
- [x] Card batches show total, used and fresh counts, including accounts with a recorded start but no data traffic.
- [x] Purple daylight identity with a light sidebar, IBM Plex Sans Arabic, redesigned introduction/login, and clearer expiry fields.
- [x] Better server/manager presentation, manager username changes, optional API/SNMP setup, resync, permanent deletion freeing the IP, view-only deleted-server log.
- [x] JSON backup/restore with RESTORE confirmation and validation; CSV/FreeRADIUS SQL import with preview and duplicate handling; operation log and navigation.
- [x] Plan permissions enforced for writes and NAS details; relevant buttons and pages reflect permissions.
- [x] Idle duration accepts one minute; card PDF uses the same Arabic font as its design.
- [x] Browser checks for download, restore, CSV import, operations log, dashboard/login/introduction and phone layout; PostgreSQL checks for first-use trigger and backup restore; unit/shell tests.
- [ ] User updates VPS with install.sh/update.sh and tests first-login timeout, live router deletion/resync and actual credentials there: no access to the VPS/router from this workspace.
- [ ] Restored/changed network subdomains need their Caddy command reapplied on the VPS; JSON does not restore proxy/VPN config or Accounting history.

## Admin address, session and layout (23 December 2026)
- [x] Administration signs in only on admin.<domain>; main domain has no sign-in; Caddyfile serves the admin host.
- [x] Session survives reloads; one idle hour signs out with a message.
- [x] Grouped sidebar; subscribers separated from cards (own online lists); subscriber row menu with quick edits.
- [x] Quick setup removed; framed tabs/tables/sidebar; plan boxes; larger small text; Alexandria + Readex Pro; download "done" card; cancel buttons.
- [ ] User runs install.sh + update.sh on the VPS so admin.karty.tech gets its Caddy entry and certificate: no VPS access from this workspace.

## Hotspot login, renewal window and pop-ups (23 December 2026)
- [x] Several routers per network: router group instead of a NAS pattern; old accounts rewritten on first panel load after the update; verified against FreeRADIUS 3.2 with radclient.
- [x] `karty-radius-setup` writes and checks the FreeRADIUS sql/session/counter configuration; install.sh runs it.
- [x] Package idle disconnect (Idle-Timeout); renewal window with start, end and added period; restyled pop-up windows.
- [ ] User runs git pull + install.sh + update.sh on the VPS and tries card 5946 from the hotspot page: no VPS/router access from this workspace.
- [x] User clarified idle disconnect belongs in network-owner system settings, not packages.

## Deferred / outside this delivery
- Invoices, payments, balance and automatic renewal: deferred by the user.
- Assistant accounts, IP restrictions, working two-factor sign-in, package data caps, QR codes: not implemented; need a separate implementation.
- MAC-login cards and subscriber password changes: not implemented.

## Network settings and card readings
- [ ] Network-owned idle timeout, saved and synchronized for all accounts; remove package controls.
- [ ] Enable SQL accounting safely, show learned MAC without locking ordinary accounts.
- [ ] Globe for connected cards, readable time, automatic username without its caption.
- [ ] Tests and browser checks.
- [ ] User login rejection on VPS needs an affected username and actual RADIUS rejection trace; no VPS access here.
