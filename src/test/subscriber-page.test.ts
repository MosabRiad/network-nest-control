import { describe, expect, it } from "vitest";
import { whatsappLink } from "@/components/dashboard/rules";

describe("sending a subscriber's login data over WhatsApp", () => {
  it("keeps only the digits of a number written with a plus, spaces or dashes", () => {
    const link = whatsappLink("+962 79-123 4567", "بيانات الدخول");
    expect(link.startsWith("https://wa.me/962791234567?text=")).toBe(true);
  });
  it("escapes the message so a newline and Arabic words survive the link", () => {
    const link = whatsappLink("962791234567", "اسم المستخدم: ali\nكلمة المرور: a1");
    expect(link).toBe(
      "https://wa.me/962791234567?text=" +
        encodeURIComponent("اسم المستخدم: ali\nكلمة المرور: a1"),
    );
  });
});
