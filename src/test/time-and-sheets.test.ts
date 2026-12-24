import { describe, expect, it } from "vitest";
import { picturesPdf } from "@/components/dashboard/pdf";
import {
  DEFAULT_SHEET,
  addMinutes,
  cardPeriodStats,
  cardsText,
  clockLabel,
  dailyCounts,
  defaultDesign,
  designError,
  disconnectRequest,
  durationLabel,
  expiryLabel,
  fitCardSize,
  fromZone,
  isExpired,
  memoryReading,
  periodDays,
  radiusExpiration,
  radiusRows,
  sheetLayout,
  splitDuration,
  subscriberState,
  timeLeft,
  toZone,
  UNIT_MINUTES,
} from "@/components/dashboard/rules";

describe("time and validity in minutes, hours, days and months", () => {
  it("counts a month as 30 days and names a length by its largest whole unit", () => {
    expect(UNIT_MINUTES.month).toBe(30 * 24 * 60);
    expect(splitDuration(43_200)).toEqual({ value: 1, unit: "month" });
    expect(splitDuration(10_080)).toEqual({ value: 7, unit: "day" });
    expect(splitDuration(300)).toEqual({ value: 5, unit: "hour" });
    expect(splitDuration(90)).toEqual({ value: 90, unit: "minute" });
    expect(durationLabel(30)).toBe("30 دقيقة");
    expect(durationLabel(300)).toBe("5 ساعة");
    expect(durationLabel(86_400)).toBe("2 شهر");
  });

  it("ends an account at its exact minute, with no extra time", () => {
    const end = addMinutes("2026-12-23T11:00", 90);
    expect(end).toBe("2026-12-23T12:30");
    expect(isExpired(end, "2026-12-23T12:29")).toBe(false);
    expect(isExpired(end, "2026-12-23T12:30")).toBe(true);
    const account = { suspended: false, expiresAt: end, onlineServerId: null };
    expect(subscriberState(account, "2026-12-23T12:31")).toBe("expired");
    // An end given as a day still works through that whole day.
    expect(isExpired("2026-12-23", "2026-12-23T23:59")).toBe(false);
    expect(isExpired("2026-12-23", "2026-12-24T00:00")).toBe(true);
  });

  it("tells FreeRADIUS the exact end in its own server's clock", () => {
    expect(radiusExpiration("2026-12-23T12:30")).toBe("Dec 23 2026 12:30:00");
    // A server two hours ahead of UTC reads the same instant as 14:30.
    expect(radiusExpiration("2026-12-23T12:30", 120)).toBe("Dec 23 2026 14:30:00");
    expect(radiusExpiration("2026-12-31")).toBe("Jan 01 2027 00:00:00");
  });

  it("gives the package's time to FreeRADIUS in exact seconds and shows what is left", () => {
    const sub = {
      password: "1234",
      sessions: 1,
      mac: "",
      expiresAt: "2027-01-10",
      suspended: false,
      service: "hotspot" as const,
      staticIp: "10.10.0.25",
    };
    const network = { expiresAt: "2027-06-01", suspended: false };
    const rows = radiusRows(sub, { downMbps: 0, upMbps: 0, timeMinutes: 30 }, network, ["10.143.11.2"]);
    expect(rows.check).toContainEqual({ attribute: "Max-All-Session", op: ":=", value: "1800" });
    expect(rows.reply).toContainEqual({ attribute: "Framed-IP-Address", op: ":=", value: "10.10.0.25" });
    expect(timeLeft({ timeMinutes: 30 }, 600)).toBe(1200);
    expect(timeLeft({ timeMinutes: 30 }, 5000)).toBe(0);
    expect(timeLeft({ timeMinutes: 0 }, 5000)).toBeNull();
    expect(clockLabel(3725)).toBe("1:02:05");
  });

  it("shows and reads an end on the platform's own clock", () => {
    expect(toZone("2026-12-23T12:30", "Asia/Hebron")).toBe("2026-12-23T14:30");
    expect(fromZone("2026-12-23T14:30", "Asia/Hebron")).toBe("2026-12-23T12:30");
    expect(expiryLabel("2026-12-23T12:30", "Asia/Hebron")).toBe("2026-12-23 2:30 PM");
    expect(expiryLabel("2026-12-23T21:00", "Asia/Hebron")).toBe("2026-12-23 11:00 PM");
    expect(expiryLabel("2026-12-23T22:05:09", "Asia/Hebron")).toBe("2026-12-24 12:05:09 AM");
    expect(expiryLabel("2026-12-23", "Asia/Hebron")).toBe("2026-12-23");
    // An unknown zone falls back to UTC instead of breaking the page.
    expect(toZone("2026-12-23T12:30", "Nowhere/Zone")).toBe("2026-12-23T12:30");
  });
});

describe("cards on the printed sheet", () => {
  const sheet = { ...DEFAULT_SHEET };

  it("prints the chosen number of columns and rows, never more than fit", () => {
    expect(sheetLayout({ width: 50, height: 30, sheet: { ...sheet, columns: 2, rows: 4 } })).toEqual({
      columns: 2,
      rows: 4,
      perPage: 8,
    });
    // Three 70 mm cards do not fit across a 210 mm sheet with margins.
    expect(sheetLayout({ width: 70, height: 40, sheet: { ...sheet, columns: 3, rows: 2 } }).columns).toBe(2);
    expect(sheetLayout({ width: 70, height: 40, sheet: { ...sheet, landscape: true } })).toEqual({
      columns: 3,
      rows: 4,
      perPage: 12,
    });
  });

  it("sizes the card so the chosen count fills the sheet", () => {
    const counted = { ...sheet, columns: 4, rows: 10 };
    const size = fitCardSize(counted);
    expect(size).toEqual({ width: 47, height: 26 });
    expect(sheetLayout({ ...size, sheet: counted })).toEqual({ columns: 4, rows: 10, perPage: 40 });
    const design = { ...defaultDesign(1), name: "شبكة", ...size, sheet: counted };
    expect(designError(design)).toBeNull();
    expect(designError({ ...design, width: 60 })).toContain("يتسع");
    expect(designError({ ...design, sheet: { ...counted, margin: 31 } })).toContain("هامش");
  });

  it("writes one line per card in the text file", () => {
    expect(
      cardsText([
        { username: "k1001", password: "5521" },
        { username: "k1002", password: "k1002" },
      ]),
    ).toBe("k1001:5521\r\nk1002");
  });

  it("wraps each drawn sheet as one page of a PDF", () => {
    const picture = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const bytes = picturesPdf([picture, picture], { widthPt: 595.28, heightPt: 841.89, widthPx: 1654, heightPx: 2339 });
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Type /Pages /Count 2");
    expect(text.match(/\/Type \/Page /g)).toHaveLength(2);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    // Every entry of the cross-reference table points at the object it names.
    const table = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    const entries = text.slice(table).split("\n").slice(3, 3 + 8);
    entries.forEach((line, i) => {
      expect(text.slice(Number(line.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true);
    });
  });
});

describe("server readings, disconnecting and dashboard figures", () => {
  it("does not count memory the kernel can free as used", () => {
    const meminfo = "MemTotal:        4000000 kB\nMemFree:          200000 kB\nMemAvailable:    3000000 kB\nCached: 2500000 kB\n";
    expect(memoryReading(meminfo)).toEqual({ usedBytes: 1_000_000 * 1024, totalBytes: 4_000_000 * 1024 });
    expect(memoryReading("")).toBeNull();
  });

  it("asks the router to end exactly one session", () => {
    expect(disconnectRequest({ username: "k1001", sessionId: "81a00012", ip: "10.5.0.20" })).toBe(
      'User-Name = "k1001"\nAcct-Session-Id = "81a00012"\nFramed-IP-Address = 10.5.0.20',
    );
    expect(disconnectRequest({ username: "ali", sessionId: "", ip: null })).toBe('User-Name = "ali"');
  });

  it("counts the cards of a period and how the stock stands now", () => {
    const card = (patch: object) => ({
      suspended: false,
      expiresAt: "2027-03-31",
      onlineServerId: null,
      usedBytes: 0,
      createdAt: "2026-12-10",
      firstUsedAt: null,
      ...patch,
    });
    const cards = [
      card({ createdAt: "2026-12-23" }),
      card({ firstUsedAt: "2026-12-23", usedBytes: 10, onlineServerId: 5 }),
      card({ firstUsedAt: "2026-12-20", usedBytes: 10 }),
      card({ expiresAt: "2026-12-01" }),
    ];
    expect(periodDays("week", "2026-12-23")).toEqual({ from: "2026-12-17", to: "2026-12-23" });
    expect(periodDays("month", "2026-12-23")).toEqual({ from: "2026-12-01", to: "2026-12-23" });
    expect(periodDays("yesterday", "2026-12-23")).toEqual({ from: "2026-12-22", to: "2026-12-22" });
    expect(cardPeriodStats(cards, periodDays("today", "2026-12-23"), "2026-12-23T10:00")).toEqual({
      generated: 1,
      activated: 1,
      online: 1,
      working: 2,
      expired: 1,
      available: 1,
    });
    expect(cardPeriodStats(cards, periodDays("week", "2026-12-23"), "2026-12-23T10:00").activated).toBe(2);
  });

  it("counts new accounts of each of the last 14 days", () => {
    const days = dailyCounts(
      [{ createdAt: "2026-12-23" }, { createdAt: "2026-12-23" }, { createdAt: "2026-12-10" }, { createdAt: "2026-11-01" }],
      "2026-12-23",
    );
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ day: "2026-12-10", count: 1 });
    expect(days[13]).toEqual({ day: "2026-12-23", count: 2 });
  });
});
