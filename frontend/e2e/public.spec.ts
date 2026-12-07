import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./helpers";

test.describe("öffentliche Seiten", () => {
  for (const path of ["/", "/login", "/impressum", "/datenschutz", "/voranmeldung", "/voranmeldung/status"]) {
    test(`${path} ist erreichbar, zeigt den Demo-Hinweis und ist barrierefrei`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByText("Demo-Umgebung, keine echten Daten")).toBeVisible();
      await expect(page.locator("h1")).toHaveCount(1);
      await expectNoA11yViolations(page);
    });
  }

  test("keine externen Ressourcen (keine Fonts, kein Tracking)", async ({ page, baseURL }) => {
    const own = new URL(baseURL!).host;
    const external: string[] = [];
    page.on("request", (r) => {
      const url = new URL(r.url());
      if (url.protocol.startsWith("http") && url.host !== own) external.push(r.url());
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    expect(external).toEqual([]);
  });

  test("Sprache lässt sich auf Englisch umschalten", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /EN/ }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });
});
