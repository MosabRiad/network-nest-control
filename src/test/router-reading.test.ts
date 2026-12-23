import { describe, expect, it } from "vitest";
import {
  connectedAccounts,
  loginMinutes,
  pingReading,
  sessionCookiePolicy,
} from "@/components/dashboard/rules";

describe("Actual ICMP readings", () => {
  it("shows Up latency only from a successful router response", () => {
    expect(
      pingReading(
        "64 bytes from 10.143.11.2: time=12.6 ms\n1 packets transmitted, 1 received, 0% packet loss",
      ),
    ).toEqual({ ping: 12.6, loss: 0 });
  });
  it("does not invent latency when a router is unreachable", () => {
    expect(pingReading("1 packets transmitted, 0 received, 100% packet loss")).toEqual({
      ping: null,
      loss: 100,
    });
  });
});
describe("Portal session", () => {
  it("keeps embedded HTTPS preview sessions available on reload", () => {
    expect(sessionCookiePolicy("id-preview--example.lovable.app", "https")).toMatchObject({
      secure: true,
      sameSite: "none",
      httpOnly: true,
      path: "/",
    });
  });
  it("keeps VPS sessions secure and same-site", () => {
    expect(sessionCookiePolicy("network.karty.tech", "https")).toMatchObject({
      secure: true,
      sameSite: "lax",
    });
  });
  it("remember me keeps the account for seven days rather than the short inactivity setting", () => {
    expect(loginMinutes(30, true)).toBe(10080);
    expect(loginMinutes(30, false)).toBe(30);
  });
});

describe("Active devices", () => {
  it("lists each open account once, including cards, but no disconnected account", () => {
    expect(
      connectedAccounts([
        { id: 1, onlineServerId: 7 },
        { id: 1, onlineServerId: 7 },
        { id: 2, onlineServerId: null },
        { id: 3, onlineServerId: 8 },
      ]),
    ).toEqual([
      { id: 1, onlineServerId: 7 },
      { id: 3, onlineServerId: 8 },
    ]);
  });
});
