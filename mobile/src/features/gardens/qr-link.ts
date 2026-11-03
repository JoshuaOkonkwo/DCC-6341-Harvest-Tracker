// The app's URL scheme (app.json). Written out rather than built with expo-linking, which gives a
// different address in development, because a printed code has to open the same way everywhere.
const SCHEME = "harvesttracker";
const BED_QR_PREFIX = `${SCHEME}://beds/qr/`;

// What a bed's QR code holds. It names the bed by its qrIdentifier, which never changes, so the
// same code comes out every time and a printed label keeps working after the bed is renamed.
// Printed labels outlive any app version: never change this format, or old labels stop working.
export function bedQrLink(qrIdentifier: string) {
  return `${BED_QR_PREFIX}${encodeURIComponent(qrIdentifier)}`;
}

// The qrIdentifier in a scanned code, or undefined when the code isn't a bed label of ours (a menu,
// a web address, or one damaged so it no longer reads as a link).
export function parseBedQrLink(scanned: string) {
  if (!scanned.startsWith(BED_QR_PREFIX)) return undefined;
  const encoded = scanned.slice(BED_QR_PREFIX.length);
  if (encoded === "" || encoded.includes("/")) return undefined;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
}
