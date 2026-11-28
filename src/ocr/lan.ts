import type { NetworkInterfaceInfo } from "node:os";

const PRIVATE = [/^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./];
/** VPN, virtual and peer-to-peer interfaces: their private-looking addresses are not the home Wi-Fi. */
const NOT_LAN = /^(lo|utun|bridge|awdl|llw|vmnet|vboxnet|docker|veth|gif|stf|ap|anpi)/;

/** The Mac's address on the home network (the one the phone can reach). */
export function pickLanIp(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>): string | undefined {
  const candidates: Array<{ ip: string; real: boolean }> = [];
  for (const [name, infos] of Object.entries(interfaces)) {
    if (NOT_LAN.test(name)) continue;
    for (const i of infos ?? []) {
      if (i.family !== "IPv4" || i.internal || !PRIVATE.some((re) => re.test(i.address))) continue;
      candidates.push({ ip: i.address, real: /^en\d+$/.test(name) });
    }
  }
  return (candidates.find((c) => c.real) ?? candidates[0])?.ip;
}
