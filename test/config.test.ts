import { describe, expect, test } from "bun:test";
import { ConfigError, loadConfig } from "../src/config";

describe("loadConfig", () => {
  test("defaults to hiding past events", () => {
    expect(loadConfig({}).showPast).toBe(false);
  });

  test("reads SHOW_PAST as a boolean", () => {
    expect(loadConfig({ SHOW_PAST: "1" }).showPast).toBe(true);
    expect(loadConfig({ SHOW_PAST: "true" }).showPast).toBe(true);
    expect(loadConfig({ SHOW_PAST: "off" }).showPast).toBe(false);
  });

  test("rejects a non-boolean SHOW_PAST", () => {
    expect(() => loadConfig({ SHOW_PAST: "sometimes" })).toThrow(ConfigError);
  });
});
