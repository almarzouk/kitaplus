import { expect, test } from "@playwright/test";
import { authFile, type DemoRole, expectNoA11yViolations, settle } from "./helpers";

/** Start page and the menu entries each role must (and must not) see. */
const ROLES: Record<DemoRole, { sees: string[]; hidden: string[] }> = {
  "demo-traeger": { sees: ["Einrichtungen", "Benutzer", "Beiträge", "Protokoll"], hidden: [] },
  "demo-leitung": { sees: ["Anwesenheit", "Warteliste", "Dienstplan", "Protokoll"], hidden: ["Einrichtungen", "Beiträge"] },
  "demo-erzieher": { sees: ["Anwesenheit", "Nachrichten", "Speiseplan"], hidden: ["Beiträge", "Verträge", "Warteliste", "Personal", "Protokoll"] },
  "demo-verwaltung": { sees: ["Verträge", "Beiträge"], hidden: ["Anwesenheit", "Nachrichten", "Warteliste"] },
  "demo-eltern": { sees: ["Nachrichten", "Termine", "Essen"], hidden: [] },
  "demo-superadmin": { sees: ["Träger", "Benutzer", "Sicherheitsprotokoll"], hidden: [] },
};

for (const [role, spec] of Object.entries(ROLES) as [DemoRole, (typeof ROLES)[DemoRole]][]) {
  test.describe(role, () => {
    test.use({ storageState: authFile(role) });

    test("sieht das passende Menü", async ({ page }) => {
      await page.goto(role === "demo-eltern" ? "/eltern" : role === "demo-superadmin" ? "/plattform" : "/app");
      await settle(page);
      const nav = page.locator("nav");
      for (const label of spec.sees) await expect(nav.getByRole("link", { name: label, exact: true }).first()).toBeVisible();
      for (const label of spec.hidden) await expect(nav.getByRole("link", { name: label, exact: true })).toHaveCount(0);
    });

    test("alle Seiten im Menü laden ohne Fehler und ohne axe-Verstöße", async ({ page }) => {
      const failures: string[] = [];
      page.on("response", (r) => {
        if (r.url().includes("/api/") && r.status() >= 400) failures.push(`${r.status()} ${r.url()}`);
      });
      page.on("pageerror", (e) => failures.push(e.message));
      const area = role === "demo-eltern" ? "/eltern" : role === "demo-superadmin" ? "/plattform" : "/app";
      await page.goto(area);
      await settle(page);
      const links = await page.$$eval(`nav a[href^='${area}']`, (as) => [...new Set(as.map((a) => a.getAttribute("href") as string))]);
      if (role === "demo-eltern") {
        await page.goto("/eltern/mehr");
        links.push(...(await page.$$eval("main a[href^='/eltern/']", (as) => as.map((a) => a.getAttribute("href") as string))));
      }
      for (const href of [...new Set(links)]) {
        await page.goto(href);
        await settle(page);
        await expect(page.locator("h1").first()).toBeVisible();
        await expect(page.getByText(/Kein Zugriff|No access/)).toHaveCount(0);
        await expectNoA11yViolations(page);
      }
      expect(failures).toEqual([]);
    });
  });
}
