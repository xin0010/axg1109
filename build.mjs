import { existsSync } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { publicSettings } from "./database.mjs";

let url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
let key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY;
if (url === undefined && key === undefined && existsSync(new URL("./config.js", import.meta.url))) {
  ({ supabaseUrl: url, supabasePublishableKey: key } = await import("./config.js"));
}
if (!url || !key) {
  throw new Error("建置缺少 Supabase 設定。請在 Vercel 的 Production 環境設定 SUPABASE_URL 和 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY，或提供填妥的 config.js。");
}
const { supabaseUrl, supabasePublishableKey } = publicSettings(url, key);
const out = new URL("./dist/", import.meta.url);
await mkdir(out, { recursive: true });
const files = [
  "index.html", "styles.css", "app.mjs", "database.mjs", "ledger.mjs",
  "manifest.webmanifest", "app-icon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "launch.mp4",
];
await Promise.all(files.map(file => copyFile(new URL(file, import.meta.url), new URL(file, out))));
await writeFile(new URL("config.js", out),
  `export const supabaseUrl = ${JSON.stringify(supabaseUrl)};\n` +
  `export const supabasePublishableKey = ${JSON.stringify(supabasePublishableKey)};\n`);
