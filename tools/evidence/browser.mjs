import { chromium } from "playwright-core";

/** Launches the locally installed Microsoft Edge (no browser download needed). */
export async function launchBrowser() {
  const channel = process.env.EVIDENCE_BROWSER_CHANNEL || "msedge";
  return chromium.launch({ channel, headless: true });
}
