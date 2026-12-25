import { describe, expect, it } from "vitest";
import { licenseNotice, serviceFigures } from "@/components/dashboard/rules";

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
  it("counts each service on its own", () => {
    const figures = serviceFigures(
      [
        account("pppoe", 1),
        account("pppoe", null),
        account("hotspot", 1),
        account("hotspot", 1),
        account("hotspot", null, "2026-12-25"),
      ],
      "2026-12-25T08:00",
    );
    expect(figures.find((f) => f.service === "pppoe")).toMatchObject({ total: 2, online: 1, expiringToday: 0 });
    expect(figures.find((f) => f.service === "hotspot")).toMatchObject({ total: 3, online: 2, expiringToday: 1 });
    expect(figures.find((f) => f.service === "any")).toMatchObject({ total: 0, online: 0 });
  });
});
