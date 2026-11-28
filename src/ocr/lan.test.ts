import { describe, it, expect } from "vitest";
import type { NetworkInterfaceInfo } from "node:os";
import { pickLanIp } from "./lan";

const v4 = (address: string, internal = false): NetworkInterfaceInfo =>
  ({ address, family: "IPv4", internal, netmask: "255.255.255.0", mac: "00:00:00:00:00:00", cidr: `${address}/24` }) as NetworkInterfaceInfo;
const v6 = (address: string): NetworkInterfaceInfo => ({ address, family: "IPv6", internal: false, netmask: "ffff::", mac: "", cidr: null, scopeid: 0 }) as NetworkInterfaceInfo;

describe("pickLanIp", () => {
  it("picks the Wi-Fi address on a typical home network", () => {
    expect(pickLanIp({ lo0: [v4("127.0.0.1", true)], en0: [v6("fe80::1"), v4("192.168.1.23")] })).toBe("192.168.1.23");
  });

  it("accepts the other private ranges", () => {
    expect(pickLanIp({ en0: [v4("10.0.5.9")] })).toBe("10.0.5.9");
    expect(pickLanIp({ en0: [v4("172.20.0.4")] })).toBe("172.20.0.4");
  });

  it("ignores public addresses, loopback, link-local and VPN or virtual interfaces", () => {
    expect(pickLanIp({ en0: [v4("8.8.8.8")] })).toBeUndefined();
    expect(pickLanIp({ en0: [v4("169.254.3.3")] })).toBeUndefined();
    expect(pickLanIp({ utun3: [v4("192.168.99.1")], bridge0: [v4("192.168.64.1")], awdl0: [v4("192.168.5.5")] })).toBeUndefined();
  });

  it("prefers a real network card (en0, en1...) over other private addresses", () => {
    expect(pickLanIp({ vmnet8: [v4("192.168.200.1")], en0: [v4("192.168.1.23")] })).toBe("192.168.1.23");
  });

  it("is undefined when there is no network", () => {
    expect(pickLanIp({})).toBeUndefined();
  });
});
