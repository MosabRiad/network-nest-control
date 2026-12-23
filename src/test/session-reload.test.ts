import { randomBytes } from "node:crypto";
import { H3, getSession, updateSession } from "h3";
import { describe, expect, it } from "vitest";
import { sessionCookiePolicy } from "@/components/dashboard/rules";

/** Exercise the encrypted session implementation used by TanStack, with fresh requests. */
describe("Encrypted login across page reloads", () => {
  it("restores the signed-in user from the cookie and keeps anonymous requests isolated", async () => {
    const config = {
      name: "karty-session",
      password: randomBytes(32).toString("hex"),
      maxAge: 7 * 24 * 60 * 60,
      sessionHeader: false as const,
      cookie: sessionCookiePolicy("karty.tech", "https"),
    };
    const app = new H3();
    app.post("/login", async (event) => {
      await updateSession(event, config, {
        user: { role: "admin", username: "test-admin" },
        exp: Date.now() + 1_800_000,
      });
      return { ok: true };
    });
    app.get("/dashboard", async (event) => (await getSession(event, config)).data);
    const login = await app.request(new Request("https://karty.tech/login", { method: "POST" }));
    const cookies = login.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    expect(cookies).toContain("karty-session=");
    for (let i = 0; i < 3; i++) {
      const reloaded = await app.request(
        new Request("https://karty.tech/dashboard", { headers: { Cookie: cookies } }),
      );
      expect(await reloaded.json()).toMatchObject({
        user: { role: "admin", username: "test-admin" },
      });
    }
    const anonymous = await app.request("https://karty.tech/dashboard");
    expect(await anonymous.json()).not.toHaveProperty("user");
  });
});
