import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const destinations = [
  ["overview", "Executive Overview"], ["soc", "SOC Command Center"], ["monitor", "Live Event Monitor"],
  ["explorer", "Log Explorer"], ["detections", "Threat Detection"], ["incidents", "Incident Management"],
  ["investigate", "Investigation Workspace"], ["rules", "Detection Rules"], ["attack", "MITRE ATT&CK"],
  ["intelligence", "Threat Intelligence"], ["analytics", "Security Analytics"], ["reports", "Reports"],
  ["audit", "Audit Trail"], ["sources", "Data Sources"], ["settings", "Settings"], ["help", "Help & Documentation"],
];

async function open(page: Page, title: string) {
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  if (!await nav.isVisible()) await page.getByRole("button", { name: "Open workspace menu" }).click();
  await nav.getByRole("link", { name: title, exact: true }).click();
  await expect(page.getByRole("heading", { name: title, exact: true, level: 1 })).toBeVisible();
}

test("all sixteen destinations render in the synthetic profile and pass desktop axe checks", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Public synthetic demo", { exact: true })).toBeVisible();
  for (const [id, title] of destinations) {
    await open(page, title);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
    expect(results.violations.map(v => [v.id, v.nodes.map(n => n.target)]), id).toEqual([]);
  }
});

test("replay, query, alert, incident, and reports use the same workspace", async ({ page }) => {
  await page.goto("/");
  await open(page,"Live Event Monitor");
  await page.getByLabel("Speed").selectOption("12");
  await page.getByRole("button", { name: "Start replay" }).click();
  await expect(page.getByText("252 of 540 events", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pause replay" }).click();
  await expect(page.getByRole("button", { name: "Resume replay" })).toBeVisible();
  await page.getByRole("button", { name: "Resume replay" }).click();
  await page.getByRole("button", { name: "Stop replay" }).click();
  await expect(page.getByRole("button", { name: "Start replay" })).toBeVisible();

  await open(page,"Log Explorer");
  const scopedEvents = page.waitForResponse(response =>
    response.ok() && new URL(response.url()).searchParams.get("search") === "SSH password"
  );
  await page.getByLabel("Event search").fill("SSH password");
  await scopedEvents;
  await expect(page.getByRole("button", { name: /SSH password rejected/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /SSH password rejected/ }).first().click();
  await page.getByText("Raw log", { exact: true }).click();
  await expect(page.getByText(/sshd\[42\]/).first()).toBeVisible();
  await page.getByText("Structured JSON", { exact: true }).click();
  await expect(page.locator("pre").nth(1)).toContainText("correlation");
  await page.getByRole("button",{name:"Close dialog"}).click();
  await page.getByLabel("Saved query name").fill("Authentication review");
  await page.getByRole("button",{name:"Save current query"}).click();
  await expect(page.getByLabel("Load saved query")).toBeVisible();
  await page.getByRole("button",{name:"Clear filters"}).click();

  await open(page,"Threat Detection");
  await page.getByRole("button",{name:/Repeated SSH password failures/}).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button",{name:"Acknowledge alert"}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button",{name:/Repeated SSH password failures/}).first().click();
  await page.getByLabel("Assign new incident to").selectOption("Sam Okafor");
  await page.getByRole("button",{name:"Create incident"}).click();
  await expect(page.getByRole("heading",{name:"Investigation Workspace"})).toBeVisible();
  await page.getByRole("button",{name:"Mark acknowledged"}).click();
  await page.getByRole("button",{name:"Mark investigating"}).click();
  await page.getByLabel("New investigation note").fill("The fictional test owner confirmed the activity.");
  await page.getByLabel("Resolution summary").fill("Recorded the simulated investigation result.");
  await page.getByLabel("Validate the triggering rule").check();
  await page.getByRole("button",{name:"Save investigation"}).click();
  await expect(page.getByRole("paragraph").filter({ hasText: "The fictional test owner confirmed the activity." })).toBeVisible();
  await page.getByRole("button",{name:"Mark contained"}).click();
  await page.getByRole("button",{name:"Mark resolved"}).click();
  await page.getByRole("button",{name:"Mark closed"}).click();
  await expect(page.getByRole("dialog",{name:"Close this incident?"})).toBeVisible();
  await page.getByRole("button",{name:"Cancel"}).click();
  await page.getByRole("button",{name:"Investigation report"}).click();
  await page.getByRole("button",{name:"Preview report"}).click();
  await expect(page.getByRole("heading",{name:"Incident Investigation Report"})).toBeVisible();
  const pdf = page.waitForEvent("download");
  await page.getByRole("button",{name:"Generate and download PDF"}).click();
  expect((await pdf).suggestedFilename()).toBe("sentinelwatch-incident.pdf");
  await open(page,"Audit Trail");
  await page.getByLabel("Filter activity").fill("Report exported");
  await expect(page.getByText("Report exported",{exact:true})).toBeVisible();
});

test("rule changes, ATT&CK coverage, reset and independent sessions", async ({ page, browser }) => {
  await page.goto("/");
  await open(page,"Detection Rules");
  await page.getByRole("button",{name:/Repeated SSH password failures/}).first().click();
  await page.getByLabel("Enable this rule").uncheck();
  await page.getByRole("button",{name:"Save and test rule"}).click();
  await expect(page.getByText("Disabled",{exact:true})).toBeVisible();
  await open(page,"MITRE ATT&CK");
  await page.getByLabel("Enabled mappings only").check();
  await expect(page.getByText("T1110.001",{exact:true})).toHaveCount(0);
  const other = await browser.newPage();
  await other.goto("/");
  await open(other,"Detection Rules");
  await expect(other.getByText("Disabled",{exact:true})).toHaveCount(0);
  await other.close();
  await open(page,"Detection Rules");
  await page.getByRole("button",{name:"Reset rules"}).click();
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(page.getByText("Disabled",{exact:true})).toHaveCount(0);
});

for (const [format, label] of [["pdf", "PDF"], ["docx", "Word"], ["csv", "CSV"], ["json", "JSON"]]) {
  test(`downloads a scoped ${label} report from the report builder`, async ({ page }) => {
    await page.goto("/#reports");
    await page.getByLabel("Environment").selectOption("cloud");
    await page.getByLabel("Report type").selectOption("comprehensive");
    await page.getByLabel("File format").selectOption(format);
    await page.getByRole("button", { name: "Preview report" }).click();
    await expect(page.getByRole("heading", { name: "Comprehensive Security Assessment" })).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: `Generate and download ${label}` }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(`sentinelwatch-comprehensive.${format}`);
    const bytes = await readFile(await download.path());
    if (format === "pdf") expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    if (format === "docx") expect(bytes.subarray(0, 4)).toEqual(Buffer.from([80, 75, 3, 4]));
    if (format === "csv") expect(bytes.toString()).toContain("Events analyzed");
    if (format === "json") expect(JSON.parse(bytes.toString()).kind).toBe("comprehensive");
  });
}

test("exports only the checked event from Log Explorer", async ({ page }) => {
  await page.goto("/#explorer");
  const selected = page.getByRole("checkbox", { name: /^Select EV-/ }).first();
  await selected.check();
  const eventID = (await selected.getAttribute("aria-label"))?.split(" ").at(-1);
  await page.getByLabel("Data format").selectOption("json");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export 1 selected events" }).click();
  const download = await downloadPromise;
  const report = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(report.sections[0].rows).toHaveLength(1);
  expect(report.sections[0].rows[0][0]).toBe(eventID);
});

test("complete guided demo with navigation and usable mobile layouts", async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await page.getByRole("button",{name:"Guided demo",exact:true}).click();
  await expect(page.getByText("Step 1 of 9")).toBeVisible();
  for(let i=2;i<=9;i++) {
    await page.getByRole("button",{name:"Next step"}).click();
    await expect(page.getByText(`Step ${i} of 9`)).toBeVisible();
  }
  await page.getByRole("button",{name:"Finish guide"}).click();
  await expect(page.getByText("Guided demo complete.",{exact:true})).toBeVisible();
  for(const [width,height] of [[1920,1080],[1440,1000],[1280,850],[1024,768],[768,900],[390,844],[320,780]]) {
    await page.setViewportSize({width,height});
    await open(page,"Executive Overview");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const results = await new AxeBuilder({ page }).withTags(["wcag2a","wcag2aa","wcag21aa","wcag22aa"]).analyze();
  expect(results.violations.map(v => [v.id,v.nodes.map(n=>n.target)])).toEqual([]);
});
