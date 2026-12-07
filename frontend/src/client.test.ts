import { describe, expect, it } from "vitest";
import { duration, nextStatus, searchParams, timeLabel } from "./client";
import { defaults } from "./types";

describe("workspace display helpers", () => {
  it("keeps UTC labels explicit", () => {
    expect(timeLabel("2026-11-16T07:00:01+00:00")).toBe("07:00:01Z");
    expect(timeLabel("2026-11-16T07:00:01+00:00", true)).toBe("2026-11-16 07:00Z");
    expect(timeLabel(null)).toBe("—");
  });
  it("encodes filter values rather than interpreting them as a query language", () => {
    const result = new URLSearchParams(searchParams({...defaults, search:"id & src", source:"Linux auth"}));
    expect(result.get("search")).toBe("id & src");
    expect(result.get("source")).toBe("Linux auth");
    expect(result.has("start")).toBe(false);
  });
  it("only proposes one next lifecycle stage", () => {
    expect(nextStatus("Contained")).toBe("Resolved");
    expect(nextStatus("Closed")).toBeUndefined();
    expect(duration(120)).toBe("2m 0s");
  });
});
