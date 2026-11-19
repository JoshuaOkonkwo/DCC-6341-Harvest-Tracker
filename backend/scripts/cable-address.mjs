// Finds this computer's address on an iPhone's Personal Hotspot, for an iPhone plugged in by cable
// with the hotspot on. Used by `--cable` in with-local-supabase.mjs and mobile/scripts/start.mjs.
// The hotspot always hands out 172.20.10.x addresses, whatever the adapter is called, so that's
// what this looks for, rather than a fixed address that can change when the phone reconnects.

import { networkInterfaces } from "node:os";

const HOTSPOT = /^172\.20\.10\./;
const WIFI = /wi-?fi|wlan|wireless/i;

export function cableAddress() {
  const found = Object.entries(networkInterfaces())
    .flatMap(([name, addresses]) =>
      (addresses ?? [])
        .filter((a) => a.family === "IPv4" && !a.internal && HOTSPOT.test(a.address))
        .map((a) => ({ name, address: a.address })),
    )
    // The cable first, in case the computer has also joined the hotspot over Wi-Fi.
    .sort((a, b) => Number(WIFI.test(a.name)) - Number(WIFI.test(b.name)));

  const [chosen] = found;
  if (!chosen) {
    console.error(
      "No iPhone hotspot found. Turn on Personal Hotspot, plug the iPhone in, and check that " +
        "`ipconfig` shows a 172.20.10.x address.",
    );
    process.exit(1);
  }
  console.log(`Cable mode: using ${chosen.address} (${chosen.name}).`);
  return chosen.address;
}
