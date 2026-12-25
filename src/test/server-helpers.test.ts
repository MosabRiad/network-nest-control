// The deployed root helpers, run with their system commands replaced by recorders inside a
// private folder: no real firewall rule, service or Telegram call is ever made.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  FORWARD_PORT_MAX,
  FORWARD_PORT_MIN,
  forwardExpiry,
  forwardProblem,
  forwardState,
  pickForwardPort,
  type PortForward,
} from "@/components/dashboard/rules";

const sandbox = () => {
  const root = mkdtempSync(join(tmpdir(), "karty-helper-test-"));
  for (const dir of ["bin", "karty", "run", "backups"]) mkdirSync(join(root, dir));
  const stub = (name: string, body: string) =>
    writeFileSync(join(root, "bin", name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
  const run = (script: string, args: string[]) =>
    execFileSync("bash", [script, ...args], {
      env: { ...process.env, PATH: `${join(root, "bin")}:${process.env["PATH"]}`, ROOT: root },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  return { root, stub, run };
};

const forward = (patch: Partial<PortForward>): PortForward => ({
  id: 1,
  serverId: 226600001,
  protocol: "tcp",
  externalPort: 20500,
  internalPort: 8291,
  enabled: true,
  autoMinutes: 60,
  expiresAt: null,
  ...patch,
});

describe("port forward rules", () => {
  const draft = { serverId: 1, protocol: "tcp" as const, externalPort: 0, internalPort: 8291, autoMinutes: 60 };
  it("accepts a public port only inside 20000-21000, or 0 for an automatic one", () => {
    expect(forwardProblem(draft, [])).toBeNull();
    expect(forwardProblem({ ...draft, externalPort: 20000 }, [])).toBeNull();
    expect(forwardProblem({ ...draft, externalPort: 21000 }, [])).toBeNull();
    expect(forwardProblem({ ...draft, externalPort: 19999 }, [])).not.toBeNull();
    expect(forwardProblem({ ...draft, externalPort: 21001 }, [])).not.toBeNull();
    expect(forwardProblem({ ...draft, externalPort: 8291 }, [])).not.toBeNull();
    expect(forwardProblem({ ...draft, internalPort: 0 }, [])).not.toBeNull();
  });
  it("refuses a public port already used for the same protocol, and allows it for the other", () => {
    const taken = [forward({ externalPort: 20500 })];
    expect(forwardProblem({ ...draft, externalPort: 20500 }, taken)).not.toBeNull();
    expect(forwardProblem({ ...draft, protocol: "udp", externalPort: 20500 }, taken)).toBeNull();
  });
  it("draws an automatic port inside the range that is not taken", () => {
    const taken = [forward({ externalPort: FORWARD_PORT_MIN })];
    expect(pickForwardPort("tcp", taken, () => 0)).toBe(FORWARD_PORT_MIN + 1);
    expect(pickForwardPort("tcp", [], () => 0.999999)).toBe(FORWARD_PORT_MAX);
    const all = Array.from({ length: FORWARD_PORT_MAX - FORWARD_PORT_MIN + 1 }, (_, i) =>
      forward({ id: i, externalPort: FORWARD_PORT_MIN + i }),
    );
    expect(pickForwardPort("tcp", all)).toBeNull();
  });
  it("closes by itself when its period is over, and never without one", () => {
    const now = Date.parse("2026-12-25T21:00:00Z");
    expect(forwardExpiry(60, now)).toBe("2026-12-25T22:00:00");
    expect(forwardExpiry(0, now)).toBeNull();
    const open = forward({ expiresAt: "2026-12-25T22:00:00" });
    expect(forwardState(open, now)).toBe("open");
    expect(forwardState(open, now + 60 * 60_000)).toBe("expired");
    expect(forwardState(forward({ expiresAt: null }), now + 9e9)).toBe("open");
    expect(forwardState(forward({ enabled: false }), now)).toBe("off");
  });
});

describe("karty-port-forward", () => {
  it("writes rules only for checked rows, and removes them when the rows go", () => {
    const { root, stub, run } = sandbox();
    try {
      const rows = join(root, "rows");
      const calls = join(root, "iptables.log");
      // psql's answer; iptables records what it is asked and reports chains as missing once.
      stub("sudo", `cat "${rows}"`);
      stub("flock", "exit 0");
      stub(
        "iptables",
        `echo "$*" >> "${calls}"
case " $* " in
  *" -S "*|*" -C "*) for a in "$@"; do c=$a; done
    [[ " $* " == *" -S "* ]] && { [[ -f "${root}/chain-$c" ]]; exit $?; }
    [[ -f "${root}/hook-$c" ]]; exit $? ;;
  *" -N "*) touch "${root}/chain-\${@: -1}" ;;
  *" -I "*) touch "${root}/hook-\${@: -1}" ;;
esac`,
      );
      stub("conntrack", `echo "$*" >> "${root}/conntrack.log"`);
      const script = join(root, "forward.sh");
      writeFileSync(
        script,
        readFileSync("deploy/scripts/karty-port-forward", "utf8")
          .replace("$EUID -eq 0 && ", "")
          .replaceAll("/etc/karty", join(root, "karty"))
          .replaceAll("/run/", `${join(root, "run")}/`),
      );
      writeFileSync(
        rows,
        [
          "tcp 20500 10.143.11.25 8291",
          "tcp 22 10.143.11.25 22", // public port outside the range
          "tcp 20501 192.168.1.1 8291", // not a router's tunnel address
          "tcp 20502 10.143.0.1 5432", // the VPS itself
          "udp 20600 10.143.12.2 161",
        ].join("\n") + "\n",
      );
      run(script, ["apply"]);
      const log = readFileSync(calls, "utf8");
      expect(log).toContain("-t nat -A KARTY_DNAT -p tcp --dport 20500 -j DNAT --to-destination 10.143.11.25:8291");
      expect(log).toContain("-t nat -A KARTY_DNAT -p udp --dport 20600 -j DNAT --to-destination 10.143.12.2:161");
      expect(log).toContain("-A KARTY_FORWARD -p tcp -d 10.143.11.25 --dport 8291 -m conntrack --ctstate DNAT -j ACCEPT");
      expect(log).not.toContain("--dport 22 ");
      expect(log).not.toContain("192.168.1.1");
      expect(log).not.toContain("10.143.0.1:");
      expect(log.match(/-j DNAT/g)).toHaveLength(2);

      // Nothing changed: the next minute's run writes no rule.
      writeFileSync(calls, "");
      run(script, ["apply"]);
      expect(readFileSync(calls, "utf8")).not.toContain(" -A ");
      expect(readFileSync(calls, "utf8")).not.toContain(" -F ");

      // The forward was switched off or its time ended: rules flushed, its connections cut.
      writeFileSync(rows, "udp 20600 10.143.12.2 161\n");
      run(script, ["apply"]);
      const after = readFileSync(calls, "utf8");
      expect(after).toContain("-t nat -F KARTY_DNAT");
      expect(after).not.toContain("20500");
      expect(after.match(/-j DNAT/g)).toHaveLength(1);
      expect(readFileSync(join(root, "conntrack.log"), "utf8")).toContain("-D -p tcp --orig-port-dst 20500");

      // The caller cannot pass a port or an address of its own.
      expect(() => run(script, ["apply", "tcp", "22"])).toThrow();
      expect(() => run(script, ["tcp"])).toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("karty-service-restart", () => {
  it("restarts only the four named services and has no way to stop one", () => {
    const { root, stub, run } = sandbox();
    try {
      const calls = join(root, "systemctl.log");
      stub("systemctl", `echo "$*" >> "${calls}"; [[ $1 == cat && $2 == strongswan-starter.service ]] && exit 1; exit 0`);
      stub("systemd-run", `echo "run $*" >> "${calls}"`);
      stub("freeradius", "exit 0");
      stub("caddy", "exit 0");
      stub("sleep", "exit 0");
      const script = join(root, "restart.sh");
      writeFileSync(
        script,
        readFileSync("deploy/scripts/karty-service-restart", "utf8").replace("$EUID -eq 0 && ", ""),
      );
      for (const unit of ["freeradius", "xl2tpd", "ipsec", "caddy"]) run(script, [unit]);
      const log = readFileSync(calls, "utf8");
      expect(log).toContain("restart freeradius");
      expect(log).toContain("restart xl2tpd");
      // The first IPsec unit name is absent on this server; the next one is used.
      expect(log).toContain("restart strongswan\n");
      // Caddy carries the answer to the request, so it restarts a moment later.
      expect(log).toContain("--on-active=2s systemctl restart caddy");
      expect(log).not.toMatch(/\bstop\b/);
      for (const refused of ["postgresql", "karty-web", "ssh", "freeradius; reboot"]) {
        expect(() => run(script, [refused])).toThrow();
      }
      expect(() => run(script, ["freeradius", "stop"])).toThrow();
      expect(readFileSync(calls, "utf8")).not.toMatch(/postgresql|karty-web/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("leaves FreeRADIUS running when its configuration no longer loads", () => {
    const { root, stub, run } = sandbox();
    try {
      const calls = join(root, "systemctl.log");
      writeFileSync(calls, "");
      stub("systemctl", `echo "$*" >> "${calls}"; exit 0`);
      stub("freeradius", "exit 1");
      const script = join(root, "restart.sh");
      writeFileSync(
        script,
        readFileSync("deploy/scripts/karty-service-restart", "utf8").replace("$EUID -eq 0 && ", ""),
      );
      expect(() => run(script, ["freeradius"])).toThrow();
      expect(readFileSync(calls, "utf8")).not.toContain("restart");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("karty-backup", () => {
  const prepare = () => {
    const box = sandbox();
    const { root, stub } = box;
    stub("sudo", `echo "dump of \${@: -1}"`);
    // Telegram: records the form fields, keeps a copy of each file, never sees the token in argv.
    stub(
      "curl",
      `echo "$*" >> "${root}/curl.log"
for a in "$@"; do case $a in document=@*) cp "\${a#document=@}" "${root}/sent-$(basename "\${a#document=@}")" ;; esac; done
cat "${root}/telegram-answer"`,
    );
    writeFileSync(join(root, "telegram-answer"), '{"ok":true}');
    writeFileSync(join(root, "karty/karty.env"), "SESSION_SECRET=site-key-for-test\n");
    writeFileSync(join(root, "karty/ipsec-psk"), "tunnel-key-for-test\n");
    const script = join(root, "backup.sh");
    writeFileSync(
      script,
      readFileSync("deploy/scripts/karty-backup", "utf8")
        .replaceAll("/var/backups/karty", join(root, "backups"))
        .replaceAll("/etc/karty", join(root, "karty"))
        .replace("for ITEM in etc/karty ", `for ITEM in ${join(root, "karty").slice(1)} `)
        .replace("--exclude=etc/karty/backup.pass", `--exclude=${join(root, "karty").slice(1)}/backup.pass`),
    );
    return { ...box, script };
  };

  it("keeps the backup on the server and sends nothing until a password is set", () => {
    const { root, run, script } = prepare();
    try {
      writeFileSync(join(root, "karty/backup.env"), "TELEGRAM_BOT_TOKEN=111:test-token\nTELEGRAM_CHAT_ID=42\n");
      run(script, []);
      const kept = readdirSync(join(root, "backups"));
      expect(kept.filter((f) => f.endsWith(".dump"))).toHaveLength(2);
      expect(kept.some((f) => /^karty-full-.*\.tar\.gz$/.test(f))).toBe(true);
      expect(existsSync(join(root, "curl.log"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("encrypts the databases and the keys into one file and sends only that to Telegram", () => {
    const { root, run, script } = prepare();
    try {
      writeFileSync(join(root, "karty/backup.env"), "TELEGRAM_BOT_TOKEN=111:test-token\nTELEGRAM_CHAT_ID=42\n");
      writeFileSync(join(root, "karty/backup.pass"), "a-long-test-password");
      run(script, []);
      const calls = readFileSync(join(root, "curl.log"), "utf8");
      expect(calls).toContain("chat_id=42");
      expect(calls).not.toContain("111:test-token");
      const sent = readdirSync(root).filter((f) => f.startsWith("sent-"));
      expect(sent).toHaveLength(1);
      const file = join(root, sent[0] ?? "");
      // What left the server is unreadable without the password...
      const raw = readFileSync(file);
      expect(raw.includes("tunnel-key-for-test")).toBe(false);
      expect(raw.includes("dump of")).toBe(false);
      // ...and with it holds both databases and the keys, but never the password itself.
      const out = join(root, "restored");
      mkdirSync(out);
      execFileSync("bash", [
        "-c",
        `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:${join(root, "karty/backup.pass")}" -in "${file}" | tar -xz -C "${out}"`,
      ]);
      const names = execFileSync("find", [out, "-type", "f"], { encoding: "utf8" });
      expect(names).toMatch(/platform_db-.*\.dump/);
      expect(names).toMatch(/radius_db-.*\.dump/);
      expect(names).toContain("karty.env");
      expect(names).toContain("ipsec-psk");
      expect(names).not.toContain("backup.pass");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("reports a refused upload as a failure and sends a warning", () => {
    const { root, run, script } = prepare();
    try {
      writeFileSync(join(root, "karty/backup.env"), "TELEGRAM_BOT_TOKEN=111:test-token\nTELEGRAM_CHAT_ID=42\n");
      writeFileSync(join(root, "karty/backup.pass"), "a-long-test-password");
      writeFileSync(join(root, "telegram-answer"), '{"ok":false,"description":"Unauthorized"}');
      expect(() => run(script, [])).toThrow();
      expect(readFileSync(join(root, "curl.log"), "utf8")).toContain("فشل النسخ الاحتياطي");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
