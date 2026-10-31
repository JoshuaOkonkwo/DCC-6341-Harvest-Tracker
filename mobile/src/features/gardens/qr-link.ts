// The app's URL scheme (app.json). Written out rather than built with expo-linking, which gives a
// different address in development, because a printed code has to open the same way everywhere.
const SCHEME = "harvesttracker";

// What a bed's QR code holds. It names the bed by its qrIdentifier, which never changes, so the
// same code comes out every time and a printed label keeps working after the bed is renamed.
// Printed labels outlive any app version: never change this format, or old labels stop working.
export function bedQrLink(qrIdentifier: string) {
  return `${SCHEME}://beds/qr/${encodeURIComponent(qrIdentifier)}`;
}
