import { expect, test } from "vitest";
import { link, parseRoute } from "../src/lib/router.ts";

test("the home page has no path", () => {
  for (const hash of ["", "#", "#/"]) expect(parseRoute(hash).path).toEqual([]);
});

test("a path and a query", () => {
  const { path, query } = parseRoute("#/mandate/12?with=13");
  expect(path).toEqual(["mandate", "12"]);
  expect(query.get("with")).toBe("13");
});

test("a description comes back exactly as it was written, because its hash has to match", () => {
  const briefs = [
    "40 stacking chairs, black & new",
    "Is it #1? 100% yes/no + more = fine",
    "Kọ́kọ́, ẹ káàárọ̀ 🪑",
    "two lines\nand  two spaces ",
  ];
  for (const brief of briefs) {
    expect(parseRoute(link(["join", "7"], { brief })).query.get("brief")).toBe(brief);
  }
});
