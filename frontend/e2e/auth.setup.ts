import { expect, test as setup } from "@playwright/test";
import { DEMO_PASSWORD, DEMO_ROLES, PRIVATE_PASSWORD, authFile, login } from "./helpers";

const HOME: Record<string, RegExp> = {
  "demo-traeger": /\/app$/,
  "demo-leitung": /\/app$/,
  "demo-erzieher": /\/app\/anwesenheit$/,
  "demo-verwaltung": /\/app$/,
  "demo-eltern": /\/eltern$/,
  "demo-superadmin": /\/plattform$/,
};

// One login per account, reused by all specs (keeps well below the login rate limit).
for (const role of DEMO_ROLES) {
  setup(`login ${role}`, async ({ page }) => {
    await login(page, role, DEMO_PASSWORD);
    await expect(page).toHaveURL(HOME[role]); // each role lands on its own start page
    await page.context().storageState({ path: authFile(role) });
  });
}

for (const account of ["leitung", "eltern"]) {
  setup(`login ${account}`, async ({ page }) => {
    setup.skip(!PRIVATE_PASSWORD, "E2E_PRIVATE_PASSWORD not set");
    await login(page, account, PRIVATE_PASSWORD);
    await page.context().storageState({ path: authFile(account) });
  });
}
