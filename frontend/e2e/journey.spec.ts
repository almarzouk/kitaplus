import { expect, test } from "@playwright/test";
import { PRIVATE_PASSWORD, authFile, settle } from "./helpers";

// Core journey with the writable (non-demo) accounts. Needs E2E_PRIVATE_PASSWORD.
test.describe("Kernablauf", () => {
  test.skip(!PRIVATE_PASSWORD, "E2E_PRIVATE_PASSWORD not set");

  test.describe("Eltern melden ihr Kind ab", () => {
    test.use({ storageState: authFile("eltern") });

    test("Abmeldung senden und wieder zurücknehmen", async ({ page }) => {
      await page.goto("/eltern/abwesenheit");
      await settle(page);
      const withdrawButtons = page.getByRole("main").getByRole("button", { name: "Zurücknehmen" });
      const before = await withdrawButtons.count();
      await page.getByLabel("Nachricht an die Gruppe (optional)").fill("E2E: Arzttermin");
      await page.getByRole("button", { name: "Abmeldung senden" }).click();
      await expect(withdrawButtons).toHaveCount(before + 1);
      await withdrawButtons.first().click();
      await page.getByRole("dialog").getByRole("button", { name: "Zurücknehmen" }).click();
      await expect(withdrawButtons).toHaveCount(before);
    });
  });

  test.describe("Leitung übergibt ein Kind an eine berechtigte Person", () => {
    test.use({ storageState: authFile("leitung") });

    test("Einchecken (falls nötig), dann Abholen mit berechtigter Person", async ({ page }) => {
      await page.goto("/app/anwesenheit");
      await settle(page);
      const cards = page.getByRole("main").getByRole("listitem");
      const expected = cards.filter({ has: page.getByRole("button", { name: "Einchecken" }) }).first();
      let name: string;
      if ((await expected.count()) > 0) {
        name = (await expected.locator("p.text-lg").innerText()).trim();
        await expected.getByRole("button", { name: "Einchecken" }).click();
      } else {
        name = (await cards.filter({ has: page.getByRole("button", { name: "Abholen" }) }).first().locator("p.text-lg").innerText()).trim();
      }
      const card = cards.filter({ hasText: name }).first();
      await card.getByRole("button", { name: "Abholen" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("radio").first().check();
      await dialog.getByRole("button", { name: "Abholung bestätigen" }).click();
      await expect(dialog).toBeHidden();
      await expect(card.getByText("Abgeholt")).toBeVisible();
    });
  });
});
