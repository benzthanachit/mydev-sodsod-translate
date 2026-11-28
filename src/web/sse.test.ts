import { describe, it, expect } from "vitest";
import { SseParser } from "./sse";

describe("SseParser", () => {
  it("parses a single data event", () => {
    const p = new SseParser();
    expect(p.push('data: {"a":1}\n\n')).toEqual([{ data: '{"a":1}' }]);
  });

  it("parses several events in one chunk", () => {
    const p = new SseParser();
    expect(p.push("data: 1\n\ndata: 2\n\n")).toEqual([{ data: "1" }, { data: "2" }]);
  });

  it("buffers an event split across chunks", () => {
    const p = new SseParser();
    expect(p.push("data: hel")).toEqual([]);
    expect(p.push("lo\n")).toEqual([]);
    expect(p.push("\n")).toEqual([{ data: "hello" }]);
  });

  it("handles a split inside the blank-line terminator", () => {
    const p = new SseParser();
    expect(p.push("data: x\n")).toEqual([]);
    expect(p.push("\ndata: y\n\n")).toEqual([{ data: "x" }, { data: "y" }]);
  });

  it("reads the event name", () => {
    const p = new SseParser();
    expect(p.push('event: error\ndata: {"code":"x"}\n\n')).toEqual([{ event: "error", data: '{"code":"x"}' }]);
  });

  it("joins multi-line data with newlines", () => {
    const p = new SseParser();
    expect(p.push("data: a\ndata: b\n\n")).toEqual([{ data: "a\nb" }]);
  });

  it("supports CRLF line endings", () => {
    const p = new SseParser();
    expect(p.push("data: z\r\n\r\n")).toEqual([{ data: "z" }]);
  });

  it("ignores comment lines and events without data", () => {
    const p = new SseParser();
    expect(p.push(": keep-alive\n\n")).toEqual([]);
    expect(p.push(": hi\ndata: ok\n\n")).toEqual([{ data: "ok" }]);
  });

  it("does not choke on Thai text split mid-stream", () => {
    const p = new SseParser();
    expect(p.push("data: สวัส")).toEqual([]);
    expect(p.push("ดี\n\n")).toEqual([{ data: "สวัสดี" }]);
  });
});
