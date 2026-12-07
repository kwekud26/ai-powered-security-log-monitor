import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

const views = {
  overview: "Executive Overview", soc: "SOC Command Center", monitor: "Live Event Monitor",
  explorer: "Log Explorer", detections: "Threat Detection", incidents: "Incident Management",
  investigate: "Investigation Workspace", rules: "Detection Rules", attack: "MITRE ATT&CK",
  intelligence: "Threat Intelligence", analytics: "Security Analytics", reports: "Reports",
  audit: "Audit Trail", sources: "Data Sources", settings: "Settings", help: "Help & Documentation",
};

test("capture current views on desktop tablet and phone", async ({ page }) => {
  test.skip(process.env.SENTINELWATCH_CAPTURE !== "1", "Set SENTINELWATCH_CAPTURE=1 for visual QA");
  const folder = join("test-results", "visual");
  await mkdir(folder, { recursive: true });
  for (const { name, width, height } of [
    { name: "desktop", width: 1440, height: 1000 },
    { name: "tablet", width: 768, height: 1000 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width, height });
    for (const [route, title] of Object.entries(views)) {
      await page.goto("/#" + route);
      await expect(page.getByRole("heading", { name: title, exact: true, level: 1 })).toBeVisible();
      if (route === "investigate") await expect(page.getByRole("heading", { name: "Evidence timeline" })).toBeVisible();
      if (route === "reports") await expect(page.getByLabel("Report type")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + route).toBe(true);
      await page.screenshot({ path: join(folder, name + "-" + route + ".png"), animations: "disabled" });
    }
  }
});
