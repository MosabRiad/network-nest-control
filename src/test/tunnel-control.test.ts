// Exercise the real deployed script with filesystem and process dependencies redirected
// into a private sandbox. Never touch /etc/ppp or kill a real PPP session during tests.
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

describe("VPS tunnel control", () => {
  it("disables only the selected account and restores it once on enable", () => {
    const root = mkdtempSync(join(tmpdir(), "karty-tunnel-test-"));
    try {
      mkdirSync(join(root, "ppp"));
      mkdirSync(join(root, "karty"));
      mkdirSync(join(root, "bin"));
      const chap = join(root, "ppp/chap-secrets");
      const initial =
        '"karty-first" * "test-first" 10.143.11.2\n"karty-other" * "test-other" 10.143.12.2\n';
      writeFileSync(chap, initial);
      mkdirSync(join(root, "run"));
      mkdirSync(join(root, "proc/123"), { recursive: true });
      writeFileSync(join(root, "run/ppp0.pid"), "123\n");
      writeFileSync(join(root, "proc/123/comm"), "pppd\n");
      writeFileSync(
        join(root, "bin/ip"),
        '#!/bin/sh\nprintf "1: ppp0 inet 10.143.0.1 peer 10.143.11.2/32\\n2: ppp1 inet 10.143.0.1 peer 10.143.12.2/32\\n"\n',
        { mode: 0o755 },
      );
      let source = readFileSync("deploy/scripts/karty-router-state", "utf8")
        .replace("$EUID -eq 0 && ", "")
        .replaceAll("/etc/ppp", join(root, "ppp"))
        .replaceAll("/etc/karty", join(root, "karty"))
        .replaceAll("/run/", `${join(root, "run")}/`)
        .replaceAll("/proc/", `${join(root, "proc")}/`)
        .replace('kill -TERM "$PID"', `printf '%s\\n' "$PID" >> "${join(root, "killed")}"`);
      const script = join(root, "control.sh");
      writeFileSync(script, source);
      const run = (action: string) =>
        execFileSync("bash", [script, "10.143.11.2", action], {
          env: { ...process.env, PATH: `${join(root, "bin")}:${process.env["PATH"]}` },
        });
      run("disable");
      run("disable");
      expect(readFileSync(chap, "utf8")).toBe('"karty-other" * "test-other" 10.143.12.2\n');
      expect(existsSync(join(root, "karty/disabled-routers/10.143.11.2"))).toBe(true);
      expect(readFileSync(join(root, "killed"), "utf8").trim().split("\n")).toEqual(["123", "123"]);
      run("enable");
      run("enable");
      expect(readFileSync(chap, "utf8").split("\n").filter(Boolean).sort()).toEqual(
        initial.split("\n").filter(Boolean).sort(),
      );
      expect(existsSync(join(root, "karty/disabled-routers/10.143.11.2"))).toBe(false);
      expect(() => execFileSync("bash", [script, "10.143.0.10", "disable"])).toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
