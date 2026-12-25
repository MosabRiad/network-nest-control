import { describe, expect, it } from "vitest";
import { DEFAULT_TABLE_PREFS, hiddenColumns, readTablePrefs, toggleColumn } from "@/components/dashboard/rules";

describe("table columns and density chosen by the user", () => {
  it("restores saved choices and ignores unreadable ones", () => {
    expect(readTablePrefs('{"hidden":["الماك"],"compact":true}')).toEqual({ hidden: ["الماك"], compact: true });
    expect(readTablePrefs(null)).toEqual(DEFAULT_TABLE_PREFS);
    expect(readTablePrefs("not json")).toEqual(DEFAULT_TABLE_PREFS);
    expect(readTablePrefs('{"hidden":[5,"الباقة"]}')).toEqual({ hidden: ["الباقة"], compact: false });
  });
  it("hides a column by its heading wherever it sits, never the select box or actions", () => {
    const headers = ["", "إجراءات", "المشترك", "الشبكة", "الماك"];
    expect(hiddenColumns(headers, ["الماك", "إجراءات", ""])).toEqual([5]);
    expect(hiddenColumns(["", "إجراءات", "المشترك", "الماك"], ["الماك"])).toEqual([4]);
  });
  it("keeps at least one column visible", () => {
    const choices = ["المشترك", "الماك"];
    const one = toggleColumn(DEFAULT_TABLE_PREFS, "الماك", choices);
    expect(one.hidden).toEqual(["الماك"]);
    expect(toggleColumn(one, "المشترك", choices)).toEqual(one);
    expect(toggleColumn(one, "الماك", choices).hidden).toEqual([]);
  });
});
