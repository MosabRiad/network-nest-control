import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  accountLeft,
  atEndHour,
  cardsToDelete,
  batchError,
  canAddSubscriber,
  connectionTimeLabel,
  leftLabel,
  PASS_LENGTHS,
  speedLabel,
  USER_LENGTHS,
  cardState,
  radiusRows,
  sessionStale,
  subscriberState,
  usedUp,
} from "@/components/dashboard/rules";

const base = { suspended: false, expiresAt: "2027-01-10", onlineServerId: null };

describe("an account ends when its time or its validity ends, whichever is first", () => {
  it("is used up at exactly the package's time, not before", () => {
    expect(usedUp({ usedSeconds: 21_599 }, { timeMinutes: 360 })).toBe(false);
    expect(usedUp({ usedSeconds: 21_600 }, { timeMinutes: 360 })).toBe(true);
    expect(usedUp({ usedSeconds: 999_999 }, { timeMinutes: 0 })).toBe(false);
  });

  it("moves a card and a subscriber whose time is used up to ended although the validity runs", () => {
    const now = "2026-12-24T08:00";
    expect(cardState({ ...base, usedBytes: 5, timeUp: true }, now)).toBe("expired");
    expect(subscriberState({ ...base, timeUp: true }, now)).toBe("expired");
    expect(cardState({ ...base, usedBytes: 5 }, now)).toBe("used");
  });

  it("ends a card to the minute when its validity passes", () => {
    const card = { ...base, usedBytes: 5, expiresAt: "2026-12-24T08:05:00" };
    expect(cardState(card, "2026-12-24T08:04")).toBe("used");
    expect(cardState(card, "2026-12-24T08:05")).toBe("expired");
  });

  it("has FreeRADIUS send the time left as the session's length", () => {
    const setup = readFileSync("deploy/scripts/karty-radius-setup", "utf8");
    expect(setup).toContain("reply_name = Session-Timeout");
  });
});

describe("sessions are reported every minute and lost ones are closed", () => {
  it("asks the router for a report every 60 seconds", () => {
    const rows = radiusRows(
      { password: "p", sessions: 1, mac: "", expiresAt: "2027-01-10", suspended: false, service: "hotspot" },
      { downMbps: 1, upMbps: 1 },
      { expiresAt: "2027-06-01", suspended: false },
      ["10.143.11.2"],
    );
    expect(rows.reply).toContainEqual({ attribute: "Acct-Interim-Interval", op: ":=", value: "60" });
  });

  it("closes a session silent for more than 10 minutes after it had been reporting", () => {
    expect(sessionStale({ start: 0, update: 600 }, 600 + 10 * 60)).toBe(false);
    expect(sessionStale({ start: 0, update: 600 }, 600 + 10 * 60 + 1)).toBe(true);
  });

  it("keeps a session that never reported for a day, then closes it", () => {
    expect(sessionStale({ start: 0, update: null }, 3600)).toBe(false);
    expect(sessionStale({ start: 0, update: 0 }, 24 * 3600 + 1)).toBe(true);
  });
});

describe("the plan's limit counts accounts connected now", () => {
  const plan = { id: "a", name: "أ", maxActiveSubscribers: 10, maxServers: 0, blockNewAtLimit: true };
  it("accepts a new subscriber while fewer than the limit are connected", () => {
    expect(canAddSubscriber(plan, 9)).toBe(true);
    expect(canAddSubscriber(plan, 10)).toBe(false);
  });
});

describe("what is left of an account, and how it reads", () => {
  const pkg = { timeMinutes: 360, validMinutes: 60 };
  it("is the validity when it ends before the connection time", () => {
    const sub = { expiresAt: "2026-12-24T09:00:00", usedSeconds: 0 };
    expect(accountLeft(sub, pkg, "2026-12-24T08:00")).toBe(3600);
  });
  it("is the connection time when it ends before the validity", () => {
    const sub = { expiresAt: "2027-01-10", usedSeconds: 21_000 };
    expect(accountLeft(sub, pkg, "2026-12-24T08:00")).toBe(600);
  });
  it("is the whole validity for a card that waits for its first login", () => {
    const card = { expiresAt: "2027-06-01", usedSeconds: 0, firstUse: true, startedAt: null };
    expect(accountLeft(card, { timeMinutes: 5, validMinutes: 5 }, "2026-12-24T08:00")).toBe(300);
  });
  it("shows days for long periods and never hours past a day", () => {
    expect(connectionTimeLabel(90 * 86_400)).toBe("90 يوم");
    expect(connectionTimeLabel(3 * 86_400 + 5 * 3600)).toBe("3 يوم و5 ساعة");
    expect(leftLabel(6 * 86_400 + 3 * 3600 + 59)).toBe("6 يوم و3 ساعة");
    expect(leftLabel(270)).toBe("4 دقيقة و30 ثانية");
    expect(leftLabel(0)).toBe("انتهى");
  });
});

describe("card batches", () => {
  const input = {
    managerId: 1, name: "دفعة", packageId: 1, serverId: null, service: "hotspot" as const, price: 1,
    sessions: 1, count: 10, prefix: "", userLength: 6, passLength: 3, charset: "digits" as const,
    samePassword: false, fixedPassword: "", lockMac: false, firstUse: true, expiresAt: "2027-06-01",
  };
  it("are hotspot cards only, with a name of 4 to 9 and a password of 2 to 6", () => {
    expect(batchError(input, [{ id: 1 }], [])).toBeNull();
    expect(batchError({ ...input, service: "pppoe" }, [{ id: 1 }], [])).not.toBeNull();
    expect(batchError({ ...input, userLength: 10 }, [{ id: 1 }], [])).not.toBeNull();
    expect(batchError({ ...input, passLength: 7 }, [{ id: 1 }], [])).not.toBeNull();
    expect(batchError({ ...input, passLength: 2 }, [{ id: 1 }], [])).toBeNull();
    expect(USER_LENGTHS.start).toBe(6);
    expect(PASS_LENGTHS.start).toBe(3);
  });
  it("writes a package speed for the router in kilobits", () => {
    expect(speedLabel({ downMbps: 2, upMbps: 0.512 })).toBe("2000k / 512k");
  });
});

describe("a network's own settings", () => {
  it("ends a subscription at the hour the network chose, on the day it ends", () => {
    // 30 days from 10:17 local: the same day, at 11 PM on the platform's clock (UTC+2).
    expect(atEndHour("2027-01-23T08:17", 23, "Asia/Hebron", 43_200)).toBe("2027-01-23T21:00");
    expect(atEndHour("2027-01-23T08:17", null, "Asia/Hebron", 43_200)).toBe("2027-01-23T08:17");
    // A period shorter than a day keeps its exact end.
    expect(atEndHour("2027-01-23T08:17", 23, "Asia/Hebron", 60)).toBe("2027-01-23T08:17");
  });

  it("deletes a card the chosen days after its validity ended, never a subscriber", () => {
    const now = Date.parse("2026-12-24T08:00:00Z");
    const card = { id: 1, batchId: 4, expiresAt: "2026-12-23T07:59:00", timeUp: false, lastLoginAt: null };
    const policy = { cardDeleteDays: 1, cardQuotaDeleteDays: 0 };
    expect(cardsToDelete([card], policy, now)).toEqual([1]);
    expect(cardsToDelete([{ ...card, expiresAt: "2026-12-23T08:01:00" }], policy, now)).toEqual([]);
    expect(cardsToDelete([{ ...card, batchId: null }], policy, now)).toEqual([]);
    expect(cardsToDelete([card], { cardDeleteDays: 0, cardQuotaDeleteDays: 0 }, now)).toEqual([]);
  });

  it("deletes a card whose time is used up the chosen days after its last login", () => {
    const now = Date.parse("2026-12-24T08:00:00Z");
    const card = { id: 2, batchId: 4, expiresAt: "2027-06-01", timeUp: true, lastLoginAt: "2026-12-22T07:00:00" };
    const policy = { cardDeleteDays: 0, cardQuotaDeleteDays: 2 };
    expect(cardsToDelete([card], policy, now)).toEqual([2]);
    expect(cardsToDelete([{ ...card, timeUp: false }], policy, now)).toEqual([]);
    expect(cardsToDelete([{ ...card, lastLoginAt: "2026-12-23T07:00:00" }], policy, now)).toEqual([]);
  });
});
