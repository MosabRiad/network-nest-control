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

  it("closes a session silent for more than 3 minutes after it had been reporting", () => {
    expect(sessionStale({ start: 0, update: 600 }, 600 + 3 * 60)).toBe(false);
    expect(sessionStale({ start: 0, update: 600 }, 600 + 3 * 60 + 1)).toBe(true);
  });

  it("keeps a session that never reported for an hour, then closes it", () => {
    expect(sessionStale({ start: 0, update: null }, 3600)).toBe(false);
    expect(sessionStale({ start: 0, update: 0 }, 3600 + 1)).toBe(true);
  });
});
