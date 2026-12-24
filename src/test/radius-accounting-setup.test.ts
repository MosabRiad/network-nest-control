import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("RADIUS accounting installer", () => {
  it("enables missing SQL accounting, is repeatable and rolls back before a refused restart", () => {
    const root = mkdtempSync(join(tmpdir(), "karty-accounting-"));
    try {
      for (const folder of ["mods-available", "mods-enabled", "sites-enabled", "bin"]) mkdirSync(join(root, folder));
      writeFileSync(join(root, "radiusd.conf"), "# isolated test\n");
      const original = "authorize {\n sql\n}\naccounting {\n # sql\n}\npost-auth {\n # sql\n}\nsession {\n}\n";
      const site = join(root, "sites-enabled/default");
      writeFileSync(site, original);
      writeFileSync(join(root, "mods-available/sql"), "original sql\n");
      const counter = join(root, "mods-available/sqlcounter");
      const stock = "sqlcounter noresetcounter {\n\tcheck_name = Max-All-Session\n\tkey = User-Name\n}\n";
      writeFileSync(counter, stock);
      writeFileSync(join(root, "env"), "RADIUS_DATABASE_URL=postgresql://test:dummy@localhost:5432/test\n");
      writeFileSync(join(root, "bin/check"), "#!/bin/sh\nexit ${FAIL_CHECK:-0}\n", { mode: 0o755 });
      writeFileSync(join(root, "bin/systemctl"), `#!/bin/sh\necho restart >> '${join(root, "restarts")}'\n`, { mode: 0o755 });
      const env = { ...process.env, RADDB: root, KARTY_ENV: join(root, "env"), RADIUSD: join(root, "bin/check"), PATH: `${join(root, "bin")}:${process.env["PATH"]}` };
      const run = (extra = {}) => execFileSync("bash", ["deploy/scripts/karty-radius-setup"], { env: { ...env, ...extra }, stdio: "pipe" });
      run();
      const good = readFileSync(site, "utf8");
      expect(good).toMatch(/accounting \{\n\s*sql\n/);
      expect(good).toMatch(/post-auth \{\n\s*sql\n/);
      // The time left goes to the router as the session's length, written once.
      const timed = readFileSync(counter, "utf8");
      expect(timed).toBe("sqlcounter noresetcounter {\n\tcheck_name = Max-All-Session\n\treply_name = Session-Timeout\n\tkey = User-Name\n}\n");
      run();
      expect(readFileSync(site, "utf8")).toBe(good);
      expect(readFileSync(counter, "utf8")).toBe(timed);
      const restartCount = readFileSync(join(root, "restarts"), "utf8");
      writeFileSync(site, original);
      writeFileSync(join(root, "mods-available/sql"), "original sql\n");
      writeFileSync(counter, stock);
      expect(() => run({ FAIL_CHECK: "1" })).toThrow();
      expect(readFileSync(counter, "utf8")).toBe(stock);
      expect(readFileSync(site, "utf8")).toBe(original);
      expect(readFileSync(join(root, "mods-available/sql"), "utf8")).toBe("original sql\n");
      expect(readFileSync(join(root, "restarts"), "utf8")).toBe(restartCount);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});
