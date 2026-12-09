import { access, cp, mkdir } from "node:fs/promises";
import path from "node:path";

const source = path.resolve(
  "node_modules/@mediapipe/hands",
);
const destination = path.resolve("public/mediapipe-hands");

try {
  await access(source);
} catch {
  console.warn("MediaPipe package is not installed yet; skipping asset sync.");
  process.exit(0);
}

await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true, force: true });
console.log("Synced MediaPipe Hands model and WASM assets.");
