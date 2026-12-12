const { randomUUID } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { parse } = require("csv-parse/sync");
const request = require("supertest");
const app = require("../../src/app");
const AuditLog = require("../../src/models/AuditLog");
const BackgroundJob = require("../../src/models/BackgroundJob");
const Customer = require("../../src/models/Customer");
const Invoice = require("../../src/models/Invoice");
const TenantMember = require("../../src/models/TenantMember");
const User = require("../../src/models/User");
const { hashPassword } = require("../../src/utils/password");
const { createWorkspace } = require("./localWorkspace");
const { openBrowser } = require("./jobsBrowser");

async function verifyAuditReportsBrowser() {
  const [owner, other, accountant, admin] = await Promise.all([
    createWorkspace("AuditEdgeOwner"), createWorkspace("AuditEdgeOther"),
    createWorkspace("AuditEdgeAccountant", "accountant"), createWorkspace("AuditEdgeAdmin", "admin")
  ]);
  await TenantMember.create([
    { tenantId: other.tenant.id, userId: owner.user.id, role: "admin" },
    { tenantId: owner.tenant.id, userId: accountant.user.id, role: "accountant" },
    { tenantId: owner.tenant.id, userId: admin.user.id, role: "admin" }
  ]);
  const password = randomUUID();
  const passwordHash = await hashPassword(password);
  await User.updateMany({ _id: { $in: [owner.user.id, accountant.user.id, admin.user.id] } }, { $set: { passwordHash } });
  const site = await openBrowser();
  const openPage = async () => {
    const page = await site.browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    page.setDefaultTimeout(10000);
    return page;
  };
  const page = await openPage();
  const visit = (path, tab = page) => tab.goto(site.url + path);
  const nav = (name, tab = page) => tab.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name, exact: true });
  const click = (name, tab = page) => tab.getByRole("button", { name, exact: true }).click();
  async function login(tab, user) {
    await visit("/login", tab);
    await tab.getByLabel("Email").fill(user.email);
    await tab.getByLabel("Password").fill(password);
    await click("Login", tab);
    await tab.getByRole("button", { name: new RegExp(owner.tenant.name) }).click();
    await tab.getByRole("heading", { name: "Financial dashboard" }).waitFor();
  }
  const countText = (label, value, tab = page) => tab.getByText(label, { exact: true }).locator("..").getByText(value, { exact: true }).waitFor();
  async function verifyBalances(paid, outstanding, available) {
    await nav("Reports").click();
    await countText("Total issued", "₹10,000.00");
    await countText("Recorded payments", paid);
    await countText("Outstanding", outstanding);
    await countText("Imported incoming", "₹10,000.00");
    await countText("Available credits", available);
  }
  async function submitCsv(lines) {
    await visit("/transactions/import");
    await page.getByLabel("Bank statement CSV").setInputFiles({ name: "m10-fixture.csv", mimeType: "text/csv",
      buffer: Buffer.from(["date,reference,description,amount,type", ...lines].join("\n")) });
    await click("Preview CSV");
    await page.getByRole("heading", { name: "Import preview" }).waitFor();
    await click("Confirm import");
  }
  async function acceptCredit(description, runBatch = false) {
    await nav("Reconciliation").click();
    await page.getByRole("button", { name: new RegExp(description) }).click();
    if (runBatch) {
      await click("Run recent batch");
      await page.getByText(/credits processed/).waitFor();
    }
    await click("Confirm match");
    await click("Confirm decision");
    await page.getByText("Match confirmed.", { exact: true }).waitFor();
  }
  try {
    await login(page, owner.user);
    await visit("/customers/new");
    const customerName = '=Example, "North"';
    await page.getByLabel("Name", { exact: true }).fill(customerName);
    await page.getByLabel("Notes", { exact: true }).fill("synthetic private customer note");
    await click("Save customer");
    await page.getByRole("heading", { name: customerName, exact: true }).waitFor();
    const customer = await Customer.findOne({ tenantId: owner.tenant.id, name: customerName });
    await visit("/invoices/new");
    await page.getByLabel("Customer", { exact: true }).selectOption(customer.id);
    await page.getByLabel("Issue date", { exact: true }).fill("2025-05-01");
    await page.getByLabel("Due date", { exact: true }).fill("2025-05-15");
    await page.getByLabel("Description", { exact: true }).fill("Synthetic M10 invoice");
    await page.getByLabel("Unit price (₹)", { exact: true }).fill("10000");
    await click("Save draft");
    await click("Mark as issued");
    await click("Confirm");
    await page.getByText("Invoice issued.", { exact: true }).waitFor();
    const invoice = await Invoice.findOne({ tenantId: owner.tenant.id, customerId: customer.id });
    await submitCsv([
      `2025-05-07,EDGE-M10-FIRST,First credit ${invoice.invoiceNumber},6000,credit`,
      `2025-05-08,EDGE-M10-SECOND,Second credit ${invoice.invoiceNumber},4000,credit`
    ]);
    await page.getByText("2 imported · 0 invalid · 0 duplicates · 0 skipped").waitFor();
    await verifyBalances("₹0.00", "₹10,000.00", "₹10,000.00");
    await acceptCredit("First credit", true);
    await verifyBalances("₹6,000.00", "₹4,000.00", "₹4,000.00");
    await acceptCredit("Second credit");
    await verifyBalances("₹10,000.00", "₹0.00", "₹0.00");
    await visit("/invoices/" + invoice.id);
    await page.getByRole("row").filter({ hasText: /₹4,000\.00/ }).getByRole("button", { name: "Reverse allocation" }).click();
    await page.getByLabel("Reversal reason").fill("synthetic private reversal note");
    await click("Confirm reversal");
    await page.getByText("Reversed", { exact: true }).waitFor();
    await verifyBalances("₹6,000.00", "₹4,000.00", "₹4,000.00");
    await nav("Dashboard").click();
    await countText("Recorded invoice payments", "₹6,000.00");
    await countText("Outstanding invoices", "₹4,000.00");
    await countText("Imported incoming amount", "₹10,000.00");

    const excluded = await Customer.create({ tenantId: owner.tenant.id, name: "Excluded report customer" });
    await Invoice.create({
      tenantId: owner.tenant.id, customerId: excluded.id, invoiceNumber: "M10-EXCLUDED",
      issueDate: "2025-06-01", dueDate: "2025-06-10", status: "draft", subtotalPaise: 10000, totalPaise: 10000
    });
    await nav("Reports").click();
    await page.getByLabel("Report type").selectOption("invoices");
    await page.getByLabel("Customer", { exact: true }).selectOption(customer.id);
    await page.getByLabel("Status", { exact: true }).selectOption("partially_paid");
    await page.getByLabel("From date (UTC)", { exact: true }).fill("2025-05-01");
    await page.getByLabel("Through date (UTC)", { exact: true }).fill("2025-05-01");
    await click("Apply filters");
    await page.getByRole("link", { name: invoice.invoiceNumber, exact: true }).waitFor();
    expect(await page.getByRole("link", { name: "M10-EXCLUDED", exact: true }).count()).toBe(0);
    const downloaded = page.waitForEvent("download");
    await click("Download CSV");
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe("invoices-report.csv");
    expect(parse(await readFile(await file.path()), { columns: true })).toMatchObject([{
      Invoice: invoice.invoiceNumber, Customer: "'" + customerName, "Paid INR": "6000.00"
    }]);
    await page.route("**/api/reports/invoices/export?*", (route) => route.fulfill({
      status: 422, json: { success: false, message: "Narrow the report filters and retry." }
    }));
    await click("Download CSV");
    await page.getByText("Narrow the report filters and retry.", { exact: true }).waitFor();
    await page.unroute("**/api/reports/invoices/export?*");
    await page.route("**/api/reports/invoices?*", (route) => route.fulfill({
      status: 503, json: { success: false, message: "Synthetic unavailable report" }
    }));
    await click("Reset filters");
    await page.getByText("Synthetic unavailable report", { exact: true }).waitFor();
    await page.unroute("**/api/reports/invoices?*");

    let failures = 3;
    const update = BackgroundJob.updateOne.bind(BackgroundJob);
    const fault = vi.spyOn(BackgroundJob, "updateOne").mockImplementation((filter, changes, options) => {
      if (failures && changes.$set?.status === "completed") {
        failures--;
        throw new Error("synthetic private worker failure");
      }
      return update(filter, changes, options);
    });
    try {
      await submitCsv(["2025-05-09,EDGE-M10-RETRY,Synthetic debit,1,debit"]);
      await page.getByText("Processing stopped before completion.", { exact: true }).waitFor();
      await nav("Audit Logs").click();
      await page.getByRole("cell", { name: "Background job failed", exact: true }).waitFor();
      await page.getByText("Rows written before failure 1", { exact: true }).waitFor();
      await nav("Job history").click();
      await click("Retry");
      await page.getByText("1 imported · 0 invalid · 0 duplicates · 0 skipped").waitFor();
    } finally {
      fault.mockRestore();
    }

    await nav("Audit Logs").click();
    for (const text of ["Customer created", "Invoice issued", "Suggested match confirmed and payment allocated",
      "Payment reversed", "Manual background job retry requested"]) {
      await page.getByRole("cell", { name: text, exact: true }).first().waitFor();
    }
    await page.getByRole("table").getByText("Background worker", { exact: true }).first().waitFor();
    expect(await page.getByText(/synthetic private/).count()).toBe(0);
    const failed = await AuditLog.findOne({ tenantId: owner.tenant.id, action: "job.failed" });
    expect(await AuditLog.countDocuments({ correlationId: failed.correlationId, action: "job.completed" })).toBe(1);
    await page.getByLabel("Action type").selectOption("invoice.issued");
    await page.getByLabel("Resource type").selectOption("invoice");
    await click("Apply filters");
    await page.getByRole("row").filter({ hasText: invoice.id }).waitFor();
    expect(await page.getByRole("row").count()).toBe(2);
    await click("Reset filters");
    await Promise.all(Array.from({ length: 8 }, (_, index) => request(app).post("/api/customers")
      .auth(owner.token, { type: "bearer" }).send({ name: "Audit pagination " + index }).expect(201)));
    await click("Refresh");
    await page.getByText(/Page 1 of 2/).waitFor();
    await click("Next");
    await page.getByText(/Page 2 of 2/).waitFor();

    const adminPage = await openPage();
    await login(adminPage, admin.user);
    await nav("Audit Logs", adminPage).click();
    await adminPage.getByLabel("Action type").selectOption("invoice.issued");
    await click("Apply filters", adminPage);
    await adminPage.getByRole("cell", { name: "Invoice issued", exact: true }).waitFor();
    await adminPage.close();
    const accountantPage = await openPage();
    await login(accountantPage, accountant.user);
    expect(await nav("Audit Logs", accountantPage).count()).toBe(0);
    await visit("/audit-logs", accountantPage);
    await accountantPage.getByRole("heading", { name: "Access denied" }).waitFor();
    await nav("Reports", accountantPage).click();
    await countText("Recorded payments", "₹6,000.00", accountantPage);
    await accountantPage.getByLabel("Report type").selectOption("customers");
    await accountantPage.getByRole("link", { name: customerName, exact: true }).waitFor();
    const accountantDownload = accountantPage.waitForEvent("download");
    await click("Download CSV", accountantPage);
    expect((await accountantDownload).suggestedFilename()).toBe("customers-report.csv");
    await request(app).get("/api/audit-logs").auth(accountant.token, { type: "bearer" }).expect(403);
    await accountantPage.close();

    await page.getByRole("button", { name: owner.tenant.name, exact: true }).click();
    await page.getByRole("button", { name: new RegExp(other.tenant.name) }).click();
    await page.getByText("No audit events match these filters.", { exact: true }).waitFor();
    await nav("Reports").click();
    await countText("Total issued", "₹0.00");
    await page.getByLabel("Report type").selectOption("invoices");
    await page.getByText("No report rows match these filters.", { exact: true }).waitFor();
    const emptyDownload = page.waitForEvent("download");
    await click("Download CSV");
    expect(parse(await readFile(await (await emptyDownload).path()), { columns: true })).toEqual([]);
  } finally {
    await site.close();
  }
}

module.exports = { verifyAuditReportsBrowser };
