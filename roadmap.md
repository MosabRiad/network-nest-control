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
- [x] Network-owned idle timeout; SQL accounting enabled by the setup script; learned MAC shown; globe for connected cards; readable time; automatic username.

## Session end, limits and remaining settings (24 December 2026)
- [x] FreeRADIUS answers the time left (Session-Timeout) so a session ends when time or validity runs out; verified on FreeRADIUS 3.2 with radclient.
- [x] Router reports every 60 s (Acct-Interim-Interval); lost sessions closed; first-login validity uses the server clock when the router's is off.
- [x] Ended cards (time or validity) move to Ended; first/last login shown; plan limit counts accounts connected now.
- [x] Batch form: hotspot only, name 4-9 (6), password 2-6 (3), password hidden when equal to the name.
- [x] 12-hour times, days in durations, remaining = earlier of validity and time, speeds in kilobits with a 1-10 M list.
- [x] Network settings: subscription end hour, card deletion after validity/time; card check page; Arabic hotspot errors.txt.
- [ ] User runs git pull + install.sh + update.sh on the VPS and opens the panel once: no VPS access from here.
- [ ] Not built: per-second local countdown, per-reason Arabic messages from FreeRADIUS, refusing logins at the plan limit inside FreeRADIUS.
- [ ] Network settings page not opened in a browser here (owner address is blocked in the dev server); its form has a unit test only.

## Interface and account rules (24 December 2026)
- [x] Subscriber/card usernames 4–10, passwords 2–7, including fixed/generated passwords; test limits.
- [x] Separate permanent subscriber figures from cards; show all live sessions without collapsing concurrent sessions; remove tab/sidebar counts and redundant KPIs.
- [x] Unified speed control; remove NAS selector/display from packages; simplify NAS columns.
- [x] Group card check details and network/admin settings; polish tables, dialogs, navigation and selection feedback.
- [x] Confirmation before impactful actions; account status in usage monitoring.
- [x] Unit tests and browser checks; VPS verification waits for user deployment.
- [ ] Verify live multi-session readings and router disconnect on user VPS: no access here; 133 tests and desktop/phone browser checks passed locally (3 external PostgreSQL tests skipped).

## Smooth navigation and silent updates (24 December 2026)
- [x] Remove delayed panel entrance animations and keyed main remounts; preload navigation on intent.
- [x] Refresh account/package/batch readings every 3 seconds without router probes or blanking the page; full platform/routers refresh every 30 seconds.
- [x] Verify polling, unchanged form state, hidden-page pause, no overlapping requests, desktop/phone navigation; 136 tests passed, 3 external database tests skipped. No per-second countdown added.
- [ ] Apply this update on user VPS and verify latency with its real records and routers: no VPS access here.

## Package-owned validity and dialogs (24 December 2026)
- [x] New subscribers use package validity from first login, without manual end/trial overrides.
- [x] Add bounded automatic conversion of old fixed-end accounts from actual first Accounting login, preserving usage and syncing RADIUS; deployment verification is listed below.
- [x] Refine shared dialogs and confirmations; package expiry and desktop/mobile dialog checks pass locally, including pending-action protection.
- [ ] Apply on user VPS and verify existing live sessions: no VPS access here.

## Teal identity, sign-in and merged dashboard (25 December 2026)
- [x] Teal/sky daylight tokens with emerald accents, light live-signal motion, new favicon.
- [x] Sign-in page redesigned as one centred card; show/hide password; no dead forgot-password link.
- [x] Quick look merged into the dashboard: network name strip, licence notice under 10 days, broadband then hotspot follow-up, card figures, latest subscribers beside server cards; 14-day chart removed from the owner dashboard. 146 tests and desktop/phone browser checks pass.
- [ ] Next batches (approved, not built): redesign of remaining pages/tabs/dialogs, phone layout and iPhone text zoom, customisable tables, batch row actions button, notifications, export dialog staying open, owner activity log, licence tab, admin table cleaner, delete-history option with same-name protection.
- [ ] Apply on user VPS (git pull + install.sh + update.sh): no VPS access here.

## Tables, batches, notifications and phone (25 December 2026)
- [x] Column and density tools saved per browser on subscribers, batches, batch cards, online cards, managers and servers tables.
- [x] Batch row actions in one menu in the first column; export window closes once its file is saved.
- [x] Notifications window with tones, tags and a counted bell; shared page/panel/button/tab styling.
- [x] Phone: bottom bar, bottom-sheet windows, 16px fields on touch screens. 149 tests and desktop/phone/iPhone-profile browser checks pass.
- [ ] Not built yet: page-by-page layout redesign beyond the shared styling, table tools on smaller tables (NAS, log, monitoring), owner activity log, licence tab, admin table cleaner, delete-history option.

## Smoothness, compact tables, licence, cleaner (25 December 2026)
- [x] Lag: unchanged accounts keep their objects, tables drawn 50 rows a page, batches grouped once, menus open without motion, blur removed, headings read on change only.
- [x] Compact tables everywhere without the density button; distinct row lines; clearer box borders/colours; window X fixed in a frame.
- [x] Subscriber add/edit as its own page (`/subscriber`); package pickers show the name only.
- [x] Dashboards: broadband + ordinary subscribers in one panel, hotspot under it; "both services" row removed.
- [x] Server readings: processor measured from /proc/stat, uptime worded with two parts and readable at laptop width; router meters hidden when never read.
- [x] Batches table headings; fresh column removed (the top "كروت جديدة" figure stays: user did not answer).
- [x] Owner card-cleanup days 1-365 (new networks default 30); delete-history option; a reused username always starts clean; verified on PostgreSQL.
- [x] Owner backup/restore tab, owner activity log, licence tab, admin table cleaner; verified in a browser against PostgreSQL (owner and administration sign-in).
- [x] 176 tests pass with the two local PostgreSQL test databases (KARTY_TEST_PLATFORM_URL / KARTY_TEST_RADIUS_URL); 166 without them.
- [ ] User runs git pull + install.sh (new columns and indexes) + update.sh on the VPS: no VPS access here; the server could not pull the private repository last time.
- [ ] Existing networks keep "no card deletion" until their owner saves the settings page once (deleting cards cannot be undone).
- [ ] Router uptime/CPU for a network's own router is not read (needs the MikroTik API reading); only the VPS's own uptime is shown, to the administration.
- [x] Same username in different networks: see the section below.

## Usernames per manager, sidebar settings, short activity log (25 December 2026)
- [x] Usernames unique inside one manager only; existing accounts renamed once under their manager in radius_db (history kept); FreeRADIUS resolves the account from the asking router. Verified on FreeRADIUS 3.2.11 (sqlite driver) with radclient and on PostgreSQL through the panel in a browser.
- [x] Owner sidebar: settings entry with an arrow (policies, backup); licence as its own sidebar entry and page.
- [x] Owner activity log keeps the latest 20 records (older rows are deleted, for the administration's log too).
- [x] 182 tests pass with the two PostgreSQL test databases.
- [ ] User runs git pull + install.sh + update.sh on the VPS, in that order and without a pause: until both ran, usernames stay unique across the platform. Not verified on the VPS's own FreeRADIUS (PostgreSQL driver) from here.

## Logo, sign-in, owner home, colours, processor reading, lighter refresh (25 December 2026)
- [x] Uploaded mark and wordmark replace the Wi-Fi symbol and typed name (sidebar, sign-in, public page, tab icon).
- [x] Sign-in form cannot put credentials in the address: POST form, button off until the page is live; checked with scripts off and on.
- [x] Owner home: connected-now strip split into subscribers/cards with router pings, six filled subscriber tiles, card figures on the viewer's day, server processor/disk/uptime.
- [x] Coloured figure cards and function-coloured buttons site-wide.
- [x] Processor measured between two readings, before the service checks.
- [x] Refresh tiers 5 s / 30 s / 60 s; lost sessions closed after 3 minutes (1 hour when never reported); repairs every 5 minutes; ended cards deleted daily (03:30 cron `karty-upkeep`). 178 tests pass with the two PostgreSQL test databases.
- [x] Example link removed from the public page (the user had already edited that paragraph himself).
- [ ] User runs git pull + install.sh (adds UPKEEP_TOKEN and the 03:30 cron) + update.sh on the VPS: no VPS access here.
- [ ] "PPPoE shows 0 while users are connected" needs the live router: accounting for PPPoE must reach FreeRADIUS; cannot be checked from here.

## Port forwards, service restarts, card statistics page, Telegram backup, SSH protection (25 December 2026)
- [x] Admin port forwards (20000-21000, auto or manual port, TCP/UDP, auto-close, copy address, on/off/delete) saved in `port_forwards` and applied by root's `karty-port-forward`; checked in a browser against PostgreSQL and with the helper's commands recorded.
- [x] Restart-only buttons for FreeRADIUS, xl2tpd, IPsec and Caddy with confirmation and log entry (`karty-service-restart`).
- [x] Card statistics moved from both home pages to their own page in the cards section of the sidebar.
- [x] Daily backup is one archive of both databases and the server's configuration and keys, encrypted and sent to Telegram in parts after `karty-backup-setup`, with a warning on failure; encryption and sending tested with Telegram replaced by a recorder.
- [x] fail2ban for SSH in install.sh; `karty-ssh-keys-only` and guide steps for key sign-in. 193 tests pass with the PostgreSQL test databases.
- [ ] User runs git pull + install.sh + update.sh on the VPS, opens 20000-21000 in Hostinger's firewall if it is on, and runs `sudo karty-backup-setup`: no VPS access here, so real firewall rules, real restarts, fail2ban and a real Telegram upload were not exercised.
- [ ] Telegram link for each network owner from his own panel: only the `manager_telegram` table is prepared.
