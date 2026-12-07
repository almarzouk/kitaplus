import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

test.describe("Zugriffsschutz", () => {
  test("ohne Anmeldung: geschützte Seiten leiten zum Login, API antwortet 401", async ({ page, request }) => {
    await page.goto("/app/kinder");
    await expect(page).toHaveURL(/\/login/);
    expect((await request.get("/api/v1/children")).status()).toBe(401);
  });

  test.describe("Erzieherin", () => {
    test.use({ storageState: authFile("demo-erzieher") });

    test("sieht Beiträge nicht: Seite zeigt 403-Zustand, API antwortet 403", async ({ page }) => {
      await page.goto("/app/beitraege");
      await expect(page.getByText("Kein Zugriff")).toBeVisible();
      expect((await page.request.get("/api/v1/fee-runs")).status()).toBe(403);
      expect((await page.request.get("/api/v1/meal-billing")).status()).toBe(403);
    });

    test("kann den Plattformbereich nicht öffnen", async ({ page }) => {
      expect((await page.request.get("/api/v1/platform/overview")).status()).toBe(403);
    });
  });

  test.describe("Eltern", () => {
    test.use({ storageState: authFile("demo-eltern") });

    test("sehen nur eigene Kinder: fremde Kind-ID wird abgewiesen", async ({ page }) => {
      const own = await (await page.request.get("/api/v1/parent/overview")).json();
      const ownIds: number[] = own.data.children.map((c: { id: number }) => c.id);
      const foreign = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((id) => !ownIds.includes(id))!;
      const res = await page.request.get(`/api/v1/parent/children/${foreign}`);
      expect([403, 404]).toContain(res.status());
      expect((await page.request.get(`/api/v1/children/${foreign}`)).status()).toBe(403);
    });

    test("kommen nicht in den Personalbereich", async ({ page }) => {
      await page.goto("/app");
      await expect(page).toHaveURL(/\/eltern/);
    });
  });

  test.describe("Demo-Konten sind schreibgeschützt", () => {
    test.use({ storageState: authFile("demo-leitung") });

    test("Schreibzugriff wird im Backend mit 403 abgelehnt", async ({ page }) => {
      await page.goto("/app");
      const cookies = await page.context().cookies();
      const csrf = cookies.find((c) => c.name === "kp_csrf")?.value ?? "";
      const res = await page.request.post("/api/v1/events", {
        headers: { "X-CSRF-Token": csrf },
        data: { title: "Test", starts_at: "2030-01-01 10:00:00" },
      });
      expect(res.status()).toBe(403);
      expect((await res.json()).type).toContain("demo-read-only");
    });
  });
});
