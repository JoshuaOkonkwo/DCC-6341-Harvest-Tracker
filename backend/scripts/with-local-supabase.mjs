// Runs a command against the local Supabase stack (`npm run db:local:start`), whatever the .env files
// say. Used by `npm run dev:local` and `npm run db:local:migrate` here, and `npm run start:local` in
// mobile/. Its DATABASE_URL wins over .env, which drizzle.config.ts loads without overriding.
//
//   node with-local-supabase.mjs [--phone[=<address>]] <command...>
//
// --phone gives the app and the API this computer's address on the local network instead of
// 127.0.0.1, so a phone on the same Wi-Fi can reach them. The address is found on every run, because
// it changes between networks. Give it explicitly (--phone=192.168.1.23) if the wrong one is picked.
// Use it on both dev:local and start:local: the API builds photo links from its own Supabase address.

import { execSync, spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import { dirname } from "node:path";

let status;
try {
  status = JSON.parse(
    execSync("npx supabase status -o json", {
      cwd: dirname(import.meta.dirname),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
} catch {
  console.error("Local Supabase isn't running. From backend/, run `npm run db:local:start`.");
  process.exit(1);
}

// The one thing this script must never do is point at the shared project.
for (const url of [status.DB_URL, status.API_URL]) {
  const { hostname } = new URL(url);
  if (hostname !== "127.0.0.1" && hostname !== "localhost") {
    console.error(`Refusing to run against a host that isn't local: ${hostname}`);
    process.exit(1);
  }
}

// Not the usual port, so this can run beside a normal `npm run dev`.
const API_PORT = "3001";

// --phone may come anywhere, since npm adds `-- --phone` after the script's own command.
let phone;
const args = process.argv.slice(2).filter((arg) => {
  if (arg !== "--phone" && !arg.startsWith("--phone=")) return true;
  phone = arg.slice("--phone=".length) || true;
  return false;
});

// Addresses only reachable inside a home, campus, or office network. Anything else would expose the
// local stack more widely than a phone on the same Wi-Fi needs.
function isPrivate(address) {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address);
}

// This computer's private IPv4 addresses, Wi-Fi first. Adapters that only exist inside the computer
// (Docker, WSL, virtual machines) or belong to a VPN are left out: a phone can't reach them.
function networkAddresses() {
  const virtual = /vethernet|wsl|docker|virtualbox|vmware|hyper-v|loopback|tailscale|zerotier|vpn/i;
  const wifi = /wi-?fi|wlan|wireless/i;
  return Object.entries(networkInterfaces())
    .filter(([name]) => !virtual.test(name))
    .flatMap(([name, addresses]) =>
      (addresses ?? [])
        .filter((a) => a.family === "IPv4" && !a.internal && isPrivate(a.address))
        .map((a) => ({ name, address: a.address })),
    )
    .sort((a, b) => Number(wifi.test(b.name)) - Number(wifi.test(a.name)));
}

let host = "127.0.0.1";
if (phone === true) {
  const [chosen, ...others] = networkAddresses();
  if (!chosen) {
    console.error(
      "No local network address found. Connect to Wi-Fi, or give one: --phone=192.168.1.23",
    );
    process.exit(1);
  }
  host = chosen.address;
  console.log(`Phone mode: using ${host} (${chosen.name}). The phone must be on the same network.`);
  if (others.length > 0) {
    const list = others.map((o) => `${o.address} (${o.name})`).join(", ");
    console.log(`Also found ${list}. If that's the right one, use --phone=<address>.`);
  }
} else if (typeof phone === "string") {
  if (!isPrivate(phone)) {
    console.error(`--phone needs a local network address, such as 192.168.1.23, not ${phone}.`);
    process.exit(1);
  }
  host = phone;
  console.log(`Phone mode: using ${host}. The phone must be on the same network.`);
}

// What the app and the API call Supabase: the same stack, by the address chosen above.
const supabaseUrl = new URL(status.API_URL);
supabaseUrl.hostname = host;
const supabaseAddress = supabaseUrl.toString().replace(/\/$/, "");

const env = {
  ...process.env,
  PORT: API_PORT,
  DATABASE_URL: status.DB_URL,
  SUPABASE_URL: supabaseAddress,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
  EXPO_PUBLIC_SUPABASE_URL: supabaseAddress,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY ?? status.ANON_KEY,
  EXPO_PUBLIC_API_URL: `http://${host}:${API_PORT}`,
};

const command = args.join(" ");
const child = spawn(command, { env, shell: true, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));
