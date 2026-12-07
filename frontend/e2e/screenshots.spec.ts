import { test } from "@playwright/test";
import { authFile, settle } from "./helpers";

// Generates the README screenshots: npx playwright test --project=screenshots
const SHOTS: { name: string; account?: string; path: string }[] = [
  { name: "start", path: "/" },
  { name: "leitung-uebersicht", account: "demo-leitung", path: "/app" },
  { name: "erzieher-anwesenheit", account: "demo-erzieher", path: "/app/anwesenheit" },
  { name: "traeger-berichte", account: "demo-traeger", path: "/app/berichte" },
  { name: "verwaltung-beitraege", account: "demo-verwaltung", path: "/app/beitraege" },
  { name: "eltern-start", account: "demo-eltern", path: "/eltern" },
  { name: "eltern-essen", account: "demo-eltern", path: "/eltern/essen" },
  { name: "plattform", account: "demo-superadmin", path: "/plattform" },
];
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };

for (const shot of SHOTS) {
  for (const [kind, viewport] of Object.entries(VIEWPORTS)) {
    test(`${shot.name} (${kind})`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 2,
        isMobile: kind === "mobile",
        hasTouch: kind === "mobile",
        locale: "de-DE",
        timezoneId: "Europe/Berlin",
        storageState: shot.account ? authFile(shot.account) : undefined,
      });
      const page = await context.newPage();
      await page.goto(shot.path);
      await settle(page);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `../docs/screenshots/${shot.name}-${kind}.png` });
      await context.close();
    });
  }
}
