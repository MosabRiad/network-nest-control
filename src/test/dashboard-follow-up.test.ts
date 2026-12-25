import { describe, expect, it } from "vitest";
import { cardPeriodStats, dashboardFigures, licenseNotice, serviceFigures } from "@/components/dashboard/rules";

describe("licence notice in a network's panel", () => {
  it("appears only when fewer than 10 days are left", () => {
    expect(licenseNotice(10)).toBeNull();
    expect(licenseNotice(28)).toBeNull();
    expect(licenseNotice(9)).toBe("متبقي 9 أيام لانتهاء الترخيص الخاص بك");
    expect(licenseNotice(5)).toBe("متبقي 5 أيام لانتهاء الترخيص الخاص بك");
  });
  it("words one day, two days and the last day", () => {
    expect(licenseNotice(2)).toBe("متبقي يومان لانتهاء الترخيص الخاص بك");
    expect(licenseNotice(1)).toBe("متبقي يوم واحد لانتهاء الترخيص الخاص بك");
    expect(licenseNotice(0)).toBe("ينتهي الترخيص الخاص بك اليوم");
    expect(licenseNotice(-1)).toBeNull();
  });
});

describe("broadband and hotspot follow-up", () => {
  const account = (service: "pppoe" | "hotspot" | "any", onlineServerId: number | null, expiresAt = "2027-06-01") => ({
    service,
    onlineServerId,
    expiresAt,
    suspended: false,
  });
  it("counts hotspot on its own and every other subscriber with broadband", () => {
    const figures = serviceFigures(
      [
        account("pppoe", 1),
        account("pppoe", null),
        account("any", 1),
        account("hotspot", 1),
        account("hotspot", 1),
        account("hotspot", null, "2026-12-25"),
      ],
      "2026-12-25T08:00",
    );
    expect(figures.map((f) => f.service)).toEqual(["pppoe", "hotspot"]);
    expect(figures[0]).toMatchObject({ total: 3, online: 2, expiringToday: 0 });
    expect(figures[1]).toMatchObject({ total: 3, online: 2, expiringToday: 1 });
  });
});

describe("owner dashboard keeps subscribers and cards apart", () => {
  const sub = (service: "pppoe" | "hotspot", onlineServerId: number | null, expiresAt = "2027-06-01") => ({
    service,
    onlineServerId,
    expiresAt,
    suspended: false,
  });
  it("counts connected subscribers by service and connected cards on their own", () => {
    const figures = dashboardFigures(
      [sub("pppoe", 1), sub("pppoe", null), sub("hotspot", 1), sub("hotspot", null, "2026-12-01")],
      [{ onlineServerId: 1 }, { onlineServerId: 1 }, { onlineServerId: null }],
      "2026-12-25T08:00",
    );
    expect(figures).toMatchObject({
      total: 4,
      onlineSubscribers: 2,
      onlinePppoe: 1,
      onlineHotspot: 1,
      onlineCards: 2,
      onlineTotal: 4,
      activeOffline: 1,
      active: 3,
      expired: 1,
    });
  });
  it("counts a card first used late at night on the viewer's own day", () => {
    const card = {
      suspended: false,
      expiresAt: "2027-06-01",
      onlineServerId: null,
      usedBytes: 1,
      createdAt: "2026-12-20",
      firstUsedAt: "2026-12-25T22:30:00",
    };
    const tomorrow = { from: "2026-12-26", to: "2026-12-26" };
    expect(cardPeriodStats([card], tomorrow, "2026-12-25T23:00").activated).toBe(0);
    expect(cardPeriodStats([card], tomorrow, "2026-12-25T23:00", 120).activated).toBe(1);
  });
  it("shows 12 total Active sessions for 3 hotspot users and 9 cards", () => {
    const figures = dashboardFigures(
      [sub("hotspot", 1), sub("hotspot", 1), sub("hotspot", 1), sub("pppoe", null)],
      Array.from({ length: 9 }, () => ({ onlineServerId: 1 })),
      "2026-12-25T08:00",
    );
    expect(figures.onlineTotal).toBe(12);
    expect([figures.onlineHotspot, figures.onlinePppoe, figures.onlineCards]).toEqual([3, 0, 9]);
  });
  it("counts simultaneous devices and broadband once in the three-part breakdown", () => {
    const session = (id: string) => ({ id, serverId: 1, ip: null, mac: "", startedAt: null });
    const figures = dashboardFigures(
      [{ ...sub("pppoe", 1), liveSessions: [session("p1"), session("p2")] }, sub("hotspot", 1)],
      [{ onlineServerId: 1, liveSessions: [session("c1"), session("c2")] }],
      "2026-12-25T08:00",
    );
    expect([figures.onlineHotspot, figures.onlinePppoe, figures.onlineCards]).toEqual([1, 2, 2]);
    expect(figures.onlineTotal).toBe(5);
    expect(figures.onlineTotal).toBe(figures.onlineHotspot + figures.onlinePppoe + figures.onlineCards);
  });
});
