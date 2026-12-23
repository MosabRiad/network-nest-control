# Current work
- [x] Rebrand to «كرتي اونلاين» with a day theme and a login screen.
- [x] Managers with expiry dates and several servers each, shown separately.
- [x] Servers page (admin-only add) with copyable MikroTik activation/removal script (L2TP/IPsec, SSTP; v6/v7).
- [x] Plans with an active-subscriber limit that blocks new subscribers only for that network (current ones continue).
- [x] Monitoring: CPU/RAM/disk, services start/stop/restart (demo readings).
- [x] Platform settings sections.
- [x] Per-network subdomain set by the administration; that address opens the network's own login page.
- [x] `deploy/` folder: install/update scripts, Caddy, systemd, L2TP/IPsec, SSTP, database schema and Arabic guide for karty.tech on the VPS.
- [x] `deploy/install.sh` ran on the user's VPS; FreeRADIUS is linked to radius_db.
- [x] Introduction page about RADIUS on the main domain; administration home moved to `/dashboard`.
- [x] Real sign-in (administration on the main domain, managers on their subdomain) and managers, servers, plans and settings saved in platform_db; host readings on the monitor page.
- [ ] User updates the VPS (`git pull`, `install.sh`, `update.sh`, `karty-create-admin admin`) and reports any error: waits on the user.
- [x] Phase 1: packages and Hotspot/PPPoE subscribers per network (add, edit, renew, suspend, delete, bulk actions, MAC search, Excel export), six network figures, written to radius_db; online and usage read from radacct; plan limit blocks new subscribers; usage page asks for the subscriber's password.
- [x] Phase 2: card batches at `/cards` (type, package, price, count, sessions, username/password length, prefix, digits or letters, username = password, fixed password, lock to a router, lock to the first device, expiry, batch name), batch list with used/total, batch page with tabs, stop/delete, Excel export; unused cards do not count toward the plan limit.
- [x] Packages: connection time (hours) and validity (days), optional lock to one router (NAS); `/nas` page lists a network's routers for its manager.
- [x] Sliding-line tabs, light motion and guided empty states across the panel.
- [ ] Card options not built: «السماح بتغيير كلمة المرور» and «كرت دخول بالماك»: waits on the user asking for them.
- [ ] Validity that starts at a card's first use (now a fixed end date per batch): waits on the user asking for it.
- [x] Phase 3: `/designs` (card size, background colour or picture, captions, currency, drag each value into place, text size and colour) and `/print` (A4 sheets of a batch with a chosen design, new cards only or all).
- [x] Number boxes can be emptied and retyped; the IPsec key field accepts the server's 16-character key.
- [ ] Phase 3 on the VPS: `git pull`, `install.sh` (adds `card_designs`), `update.sh`; a design picture saved and printed there is untested: waits on the user.
- [ ] Not built in designs: QR code on the card, copying a design, per-batch default design: waits on the user asking for them.
- [ ] Disconnect an online subscriber at once when suspended or expired (CoA through the tunnel), router readings, registering routers/subdomains on the VPS without a copied command: later build steps.
- [ ] Test the generated MikroTik script and a real subscriber login (speed, MAC lock, service type) on a real router: waits on the user having a MikroTik router.
- Deferred by the user: invoices, payment gateways, balance and auto-renew from balance.

## Current request: professional panels and real router status
- [x] Refine Arabic font, colours, cards, tables and all dialogs on desktop and phone; dialogs stay open on outside clicks.
- [x] Session cookie policy and working Remember me; encrypted-session reload/isolation tested; live readings refresh every 15 seconds.
- [x] Actual tunnel Up/Down and Ping on VPS, refresh button and open RADIUS accounts (including cards) in Active.
- [x] L2TP disable removes only its private tunnel account and terminates its PPP process; enable restores it. Safe script tested with isolated filesystem/process doubles.
- [x] L2TP kernel auto-load, MS-CHAPv2 and MODP_2048 deployment configuration.
- [x] 61 tests pass, five browser checks cover panels, dialogs, refresh and phone layout; latest build OK.
- [ ] User updates VPS via install.sh/update.sh and verifies real Ping, disable/enable, subscriber Accounting and session refresh there. No access to user's VPS from this workspace.

## Current request: stable router keys
- [x] Each server keeps its keys across openings of the script dialog; new keys only after a confirmed «توليد مفاتيح جديدة».
- [x] MikroTik script sets `pfs-group=modp2048` and `add-default-route=no` for L2TP.
- [x] `karty-add-router` can be run again: it replaces the address's old tunnel account.
- [x] The administration can add a server past the plan's limit after confirming.
- [ ] User updates the VPS (`git pull`, `install.sh` adds `server_credentials`, `update.sh`), then runs the VPS command and pastes the script once more so the running router uses the saved keys: waits on the user.
