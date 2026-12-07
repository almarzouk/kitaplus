import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? "KitaPlus-Demo!";
/** Password of the non-demo seed accounts (ADMIN_SEED_PASSWORD); journey tests are skipped without it. */
export const PRIVATE_PASSWORD = process.env.E2E_PRIVATE_PASSWORD ?? "";

export const DEMO_ROLES = ["demo-traeger", "demo-leitung", "demo-erzieher", "demo-verwaltung", "demo-eltern", "demo-superadmin"] as const;
export type DemoRole = (typeof DEMO_ROLES)[number];
export const authFile = (account: string) => `e2e/.auth/${account}.json`;

export async function login(page: Page, account: string, password: string) {
  await page.goto("/login");
  await page.fill("#email", `${account}@kitaplus.example`);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

export async function expectNoA11yViolations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const summary = result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(summary, `axe violations on ${page.url()}`).toEqual([]);
}

export async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[role=status]", { hasText: /Wird geladen|Loading/ })).toHaveCount(0);
}
