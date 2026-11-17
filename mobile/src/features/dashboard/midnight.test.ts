/// <reference types="node" />
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { millisecondsUntilMidnight } from "./midnight";
it("waits until the next local calendar day", () => {
  expect(millisecondsUntilMidnight(new Date(2026, 0, 7, 23, 59, 59))).toBe(1000);
  expect(millisecondsUntilMidnight(new Date(2026, 0, 7, 0, 0, 0))).toBe(86400000);
});
it("handles the 23- and 25-hour DST days without assuming a fixed 24-hour delay", () => {
  const file = pathToFileURL(resolve(__dirname, "midnight.ts")).href;
  const script = `import {millisecondsUntilMidnight} from ${JSON.stringify(file)};console.log(JSON.stringify([millisecondsUntilMidnight(new Date(2026,2,8)),millisecondsUntilMidnight(new Date(2026,10,1))]));`;
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    env: { ...process.env, TZ: "America/New_York" },
    encoding: "utf8",
  });
  expect(JSON.parse(output)).toEqual([23 * 60 * 60 * 1000, 25 * 60 * 60 * 1000]);
});
