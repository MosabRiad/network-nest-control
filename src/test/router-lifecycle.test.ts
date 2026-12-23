import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("permanent router deletion on the VPS", () => {
  it("removes active and disabled accounts, deletes NAS and permits the same IP again", () => {
    const root = mkdtempSync(join(tmpdir(), "karty-lifecycle-"));
    try {
      for (const dir of ["ppp", "karty/disabled-routers", "bin"])
        mkdirSync(join(root, dir), { recursive: true });
      const chap = join(root, "ppp/chap-secrets");
      writeFileSync(
        chap,
        '"karty-first" * "test-first" 10.143.11.2\n"karty-other" * "test-other" 10.143.12.2\n',
      );
      const disabled = join(root, "karty/disabled-routers/10.143.11.2");
      writeFileSync(disabled, "saved");
      const sqlLog = join(root, "sql.log");
      writeFileSync(join(root, "bin/sudo"), `#!/bin/sh\ncat >> "${sqlLog}"\n`, { mode: 0o755 });
      writeFileSync(join(root, "bin/systemctl"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
      writeFileSync(join(root, "bin/ip"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
      const env = { ...process.env, PATH: `${join(root, "bin")}:${process.env["PATH"]}` };
      const redirected = (path: string) =>
        readFileSync(path, "utf8")
          .replaceAll("$EUID -eq 0 && ", "")
          .replaceAll("[[ $EUID -eq 0 ]]", "[[ 1 -eq 1 ]]")
          .replaceAll("/etc/ppp", join(root, "ppp"))
          .replaceAll("/etc/karty", join(root, "karty"));
      const remove = join(root, "remove.sh");
      writeFileSync(remove, redirected("deploy/scripts/karty-router-sync"));
      execFileSync("bash", [remove, "remove", "10.143.11.2"], { env });
      expect(readFileSync(chap, "utf8")).toBe('"karty-other" * "test-other" 10.143.12.2\n');
      expect(existsSync(disabled)).toBe(false);
      expect(readFileSync(sqlLog, "utf8")).toContain("DELETE FROM nas WHERE nasname");
      const add = join(root, "add.sh");
      writeFileSync(add, redirected("deploy/scripts/karty-add-router"));
      execFileSync(
        "bash",
        [add, "new-router", "10.143.11.2", "karty-new", "a".repeat(16), "b".repeat(24)],
        { env },
      );
      expect(readFileSync(chap, "utf8")).toContain('"karty-new"');
      expect(readFileSync(chap, "utf8")).toContain('"karty-other"');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
