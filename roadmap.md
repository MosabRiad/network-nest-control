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

## Deferred / outside this delivery
- Invoices, payments, balance and automatic renewal: deferred by the user.
- Assistant accounts, IP restrictions, working two-factor sign-in, package data caps, QR codes: not implemented; need a separate implementation.
- MAC-login cards and subscriber password changes: not implemented.
