import { describe, expect, it } from "vitest";
import { demoSubscribers } from "@/components/dashboard/data";
import { batchError, liveSessionCount, monitoringState, onlineSessionRows, permanentSubscribers, subscriberError, type BatchInput, type Subscriber } from "@/components/dashboard/rules";

const base = demoSubscribers[0];
if (!base) throw new Error("Missing account fixture");
const account: Subscriber = { ...base, username: "1234", password: "12", firstName: "مشترك", packageId: 1, serverId: null,
  expiresAt: "2027-01-01", batchId: null, suspended: false, onlineServerId: null, usedSeconds: 0, timeUp: false };
const validate = (username: string, password: string) => subscriberError({ ...account, username, password }, [], [{ id: 1 }], []);
const batch: BatchInput = { managerId: 1, name: "دفعة", packageId: 1, serverId: null, service: "hotspot", price: 1,
  sessions: 1, count: 1, prefix: "", userLength: 4, passLength: 2, charset: "digits", samePassword: false, fixedPassword: "",
  lockMac: false, firstUse: true, expiresAt: "2027-01-01" };

describe("subscriber and card credential limits", () => {
  it("accepts username lengths 4 and 10 and rejects 3 and 11", () => {
    for (const length of [4, 10]) expect(validate("1".repeat(length), "12")).toBeNull();
    for (const length of [3, 11]) expect(validate("1".repeat(length), "12")).toContain("اسم المستخدم");
  });
  it("accepts passwords 2 and 7 and rejects 1 and 8", () => {
    for (const length of [2, 7]) expect(validate("1234", "1".repeat(length))).toBeNull();
    for (const length of [1, 8]) expect(validate("1234", "1".repeat(length))).toContain("كلمة المرور");
  });
  it("applies 2–7 to fixed card passwords too", () => {
    for (const length of [2, 7]) expect(batchError({ ...batch, fixedPassword: "1".repeat(length) }, [{ id: 1 }], [])).toBeNull();
    for (const length of [1, 8]) expect(batchError({ ...batch, fixedPassword: "1".repeat(length) }, [{ id: 1 }], [])).toContain("الباسورد الثابت");
  });
  it("includes the prefix in the name limit and caps matching passwords at 7", () => {
    expect(batchError({ ...batch, userLength: 10 }, [{ id: 1 }], [])).toBeNull();
    expect(batchError({ ...batch, userLength: 10, prefix: "a" }, [{ id: 1 }], [])).toContain("البادئة");
    expect(batchError({ ...batch, userLength: 7, samePassword: true }, [{ id: 1 }], [])).toBeNull();
    expect(batchError({ ...batch, userLength: 8, samePassword: true }, [{ id: 1 }], [])).toContain("7");
  });
});
describe("separate account totals and complete session readings", () => {
  const live = { ...account, onlineServerId: 1, liveSessions: [
    { id: "101", serverId: 1, ip: "10.0.0.2", mac: "", startedAt: "2026-12-24T09:00" },
    { id: "102", serverId: 2, ip: "10.0.0.3", mac: "", startedAt: "2026-12-24T09:01" },
  ] };
  const card = { ...live, id: 2, batchId: 1, liveSessions: [live.liveSessions[0]!] };
  it("does not include a used or online card in permanent subscriber figures", () => {
    expect(permanentSubscribers([live, card])).toEqual([live]);
    expect(liveSessionCount(permanentSubscribers([live, card]))).toBe(2);
  });
  it("counts all sessions of one account and attributes them to each router", () => {
    expect(liveSessionCount([live, card])).toBe(3);
    expect(liveSessionCount([live, card], 1)).toBe(2);
    expect(liveSessionCount([live, card], 2)).toBe(1);
    expect(onlineSessionRows([live])).toHaveLength(2);
    expect(onlineSessionRows([live]).map((s) => [s.sessionKey, s.ip])).toEqual([["101", "10.0.0.2"], ["102", "10.0.0.3"]]);
  });
  it("an authoritative empty session list does not count an old online stamp", () => {
    expect(liveSessionCount([{ ...live, liveSessions: [] }])).toBe(0);
    expect(onlineSessionRows([{ ...live, liveSessions: [] }])).toHaveLength(0);
  });
  it("keeps ended accounts with open sessions visible until they really disconnect", () => {
    expect(onlineSessionRows([{ ...live, timeUp: true }])).toHaveLength(2);
  });
  it("reports running, online, ended and suspended separately", () => {
    const now = "2026-12-24T09:00";
    expect(monitoringState(account, now)).toBe("شغّال");
    expect(monitoringState(live, now)).toBe("متصل");
    expect(monitoringState({ ...live, timeUp: true }, now)).toBe("منتهي");
    expect(monitoringState({ ...account, suspended: true }, now)).toBe("موقوف");
  });
});
