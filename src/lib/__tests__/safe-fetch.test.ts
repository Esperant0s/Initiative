import { describe, expect, it } from "vitest";
import { isPrivateAddress, normalizeCalendarUrl } from "../safe-fetch";

describe("normalizeCalendarUrl", () => {
  it("accepts https and webcal links only", () => {
    expect(normalizeCalendarUrl("webcal://p01-caldav.icloud.com/published/2/abc")?.toString()).toBe(
      "https://p01-caldav.icloud.com/published/2/abc",
    );
    expect(normalizeCalendarUrl("https://calendar.google.com/calendar/ical/x/private-y/basic.ics")).not.toBeNull();
    expect(normalizeCalendarUrl("http://example.com/a.ics")).toBeNull();
    expect(normalizeCalendarUrl("file:///etc/passwd")).toBeNull();
    expect(normalizeCalendarUrl("https://user:pw@example.com/a.ics")).toBeNull();
    expect(normalizeCalendarUrl("https://example.com:8443/a.ics")).toBeNull();
  });
});

describe("isPrivateAddress", () => {
  it("blocks internal addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "0.0.0.0"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "142.250.80.46", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
});
