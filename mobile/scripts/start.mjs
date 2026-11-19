// `npm start`: runs `expo start` with whatever .env says, normally the deployed backend.
//
//   npm start [-- --cable] [expo start options...]
//
// --cable puts this computer's iPhone hotspot address in the QR code, for an iPhone plugged in by
// cable with Personal Hotspot on. Against the local stack, use `npm run start:local -- --cable`.

import { spawn } from "node:child_process";
import { cableAddress } from "../../backend/scripts/cable-address.mjs";

const args = process.argv.slice(2);
const env = { ...process.env };
if (args.includes("--cable")) env.REACT_NATIVE_PACKAGER_HOSTNAME = cableAddress();

const command = ["expo", "start", ...args.filter((arg) => arg !== "--cable")].join(" ");
const child = spawn(command, { env, shell: true, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));
