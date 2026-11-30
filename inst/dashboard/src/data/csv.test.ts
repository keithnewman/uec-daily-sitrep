// The CSV parser that gen-types.mjs uses to read the data dictionary.
import { describe, expect, it } from "vitest";
import { parseCsv } from "../../scripts/csv.mjs";

describe("parseCsv()", () => {
  it("reads rows as objects keyed by the header", () => {
    expect(parseCsv("a,b\n1,2\n3,4\n")).toEqual([{ a: "1", b: "2" }, { a: "3", b: "4" }]);
  });

  it("handles quoted commas, newlines and doubled quotes", () => {
    const text = 'name,description\nx,"one, two"\ny,"line 1\nline 2"\nz,"say ""void"""\n';
    expect(parseCsv(text).map((r) => r.description)).toEqual(["one, two", "line 1\nline 2", 'say "void"']);
  });

  it("handles CRLF line ends, blank lines and a missing final newline", () => {
    expect(parseCsv("a,b\r\n1,2\r\n\r\n3,4")).toEqual([{ a: "1", b: "2" }, { a: "3", b: "4" }]);
  });

  it("fills missing trailing fields with empty strings", () => {
    expect(parseCsv("a,b,c\n1\n")).toEqual([{ a: "1", b: "", c: "" }]);
  });

  it("returns no rows for empty text", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("a,b\n")).toEqual([]);
  });
});
