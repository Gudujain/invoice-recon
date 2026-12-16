const { randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const User = require("../../src/models/User");
const Tenant = require("../../src/models/Tenant");
const Customer = require("../../src/models/Customer");
const Invoice = require("../../src/models/Invoice");
const Transaction = require("../../src/models/Transaction");
const { createWorkspace } = require("./localWorkspace");
const { openBrowser } = require("./jobsBrowser");

async function verifyReliabilityBrowser() {
  const member = await createWorkspace("M11BrowserMember");
  const site = await openBrowser();
  const context = await site.browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const firstName = "M11 onboarding business";
  const secondName = "M11 secondary workspace";
  const email = "m11-onboarding@example.test";
  const password = randomUUID();
  const visit = (path, tab = page) => tab.goto(site.url + path);
  const button = (name, tab = page) => tab.getByRole("button", { name, exact: true });
  const nav = (name, tab = page) => tab.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name, exact: true });
  const expectHeading = (name, tab = page) => tab.getByRole("heading", { name, exact: true }).waitFor();
  async function login(tab, workspace) {
    await visit("/login", tab);
    await tab.getByLabel("Email", { exact: true }).fill(email);
    await tab.getByLabel("Password", { exact: true }).fill(password);
    await button("Login", tab).click();
    if (workspace) await tab.getByRole("button", { name: new RegExp(workspace) }).click();
    await expectHeading("Financial dashboard", tab);
  }
  const amount = (label, value) => page.getByText(label, { exact: true }).locator("..")
    .getByText(value, { exact: true }).waitFor();
  const csv = Buffer.from([
    "date,reference,description,amount,type",
    "2025-05-08,M11-CREDIT,M11 Example Customer,8200,credit",
    "2025-05-08,M11-CREDIT,M11 Example Customer,8200,credit",
    "2025-05-08,M11-DEBIT,Office expense,15,debit",
    "2025-05-08,M11-INVALID,Invalid amount,-1,credit"
  ].join("\n"));
  const importRoute = (url) => new URL(url).pathname === "/api/jobs/import";
  const rootRoute = (path) => (url) => new URL(url).pathname === path;
  async function preview() {
    await visit("/transactions/import");
    await page.getByLabel("Bank statement CSV").setInputFiles({ name: "m11-mixed.csv", mimeType: "text/csv", buffer: csv });
    await button("Preview CSV").click();
    await expectHeading("Import preview");
  }
  try {
    await visit("/login");
    await page.getByRole("link", { name: "Create an account", exact: true }).click();
    await page.waitForURL(site.url + "/register");
    await page.getByLabel("Full name", { exact: true }).fill("M11 Test Owner");
    await page.getByLabel("Business name", { exact: true }).fill(firstName);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password", { exact: true }).fill(password);
    await button("Register").click();
    await expectHeading("Login");
    await login(page);
    await button(firstName).click();
    await page.getByRole("link", { name: "Create workspace", exact: true }).click();
    await page.getByLabel("Workspace name").fill(secondName);
    await button("Create workspace").click();
    await button(secondName).waitFor();
    await nav("Team").click();
    await button("Add member").click();
    await page.getByLabel("Email address").fill(member.user.email);
    await page.getByLabel("Workspace role").selectOption("admin");
    await button("Add to workspace").click();
    await page.getByText(member.user.name + " was added to the workspace.", { exact: true }).waitFor();
    await page.getByLabel("Role for " + member.user.name, { exact: true }).selectOption("accountant");
    await button("Save role for " + member.user.name).click();
    await page.getByText("Role updated for " + member.user.name + ".", { exact: true }).waitFor();
    const currentTenant = await Tenant.findOne({ name: secondName });

    const otherTab = await context.newPage();
    otherTab.setDefaultTimeout(10000);
    await login(otherTab, firstName);
    await button(firstName, otherTab).waitFor();
    await visit("/dashboard");
    await button(secondName).waitFor();
    await otherTab.close();

    const selectRoute = rootRoute("/api/auth/select-tenant");
    await page.route(selectRoute, (route) => route.fulfill({
      status: 503, json: { success: false, message: "Workspace service temporarily unavailable" }
    }));
    await button(secondName).click();
    await page.getByRole("button", { name: new RegExp(firstName) }).click();
    await page.getByText("Workspace service temporarily unavailable", { exact: true }).waitFor();
    await page.unroute(selectRoute);
    await visit("/dashboard");
    await button(secondName).waitFor();

    const meRoute = rootRoute("/api/auth/me");
    await page.route(meRoute, (route) => route.abort("internetdisconnected"));
    await visit("/dashboard");
    await page.getByText("Unable to restore your session. Check your connection and retry.", { exact: true }).waitFor();
    await page.unroute(meRoute);
    await button("Retry").click();
    await expectHeading("Financial dashboard");
    const dashboardRoute = rootRoute("/api/dashboard/summary");
    await page.route(dashboardRoute, (route) => route.fulfill({
      status: 500, json: { success: false, message: "Dashboard temporarily unavailable" }
    }));
    await nav("Customers").click();
    await nav("Dashboard").click();
    await page.getByText("Dashboard temporarily unavailable", { exact: true }).waitFor();
    await page.unroute(dashboardRoute);
    const privateDiagnostic = "Synthetic private dashboard diagnostic";
    const fault = vi.spyOn(Invoice, "aggregate").mockRejectedValueOnce(new Error(privateDiagnostic));
    try {
      const response = page.waitForResponse((result) => dashboardRoute(result.url()) && result.status() === 500);
      await visit("/dashboard");
      expect(await (await response).json()).toEqual({ success: false, message: "Internal Server Error" });
      await page.getByText("Internal Server Error", { exact: true }).waitFor();
      expect(await page.getByText(privateDiagnostic, { exact: false }).count()).toBe(0);
    } finally {
      fault.mockRestore();
    }
    await visit("/missing-m11-page");
    await expectHeading("404 - Page Not Found");

    const customerName = "M11 Example Customer";
    await visit("/customers/new");
    await page.getByLabel("Name", { exact: true }).fill(customerName);
    await button("Save customer").click();
    await expectHeading(customerName);
    const customer = await Customer.findOne({ tenantId: currentTenant.id, name: customerName });
    await visit("/invoices/new");
    await page.getByLabel("Customer", { exact: true }).selectOption(customer.id);
    await page.getByLabel("Issue date", { exact: true }).fill("2025-05-01");
    await page.getByLabel("Due date", { exact: true }).fill("2025-05-25");
    const items = (label) => page.getByLabel(label, { exact: true });
    await items("Description").fill("Synthetic service");
    await items("Unit price (₹)").fill("6000");
    await button("Add line item").click();
    await items("Description").nth(1).fill("Synthetic parts");
    await items("Quantity").nth(1).fill("2");
    await items("Unit price (₹)").nth(1).fill("2000");
    await items("Tax (%)").nth(1).fill("10");
    await amount("Subtotal", "₹10,000.00");
    await amount("Tax", "₹400.00");
    await amount("Total", "₹10,400.00");
    await button("Save draft").click();
    await page.getByRole("link", { name: "Edit draft", exact: true }).click();
    await items("Unit price (₹)").nth(1).fill("1000");
    await amount("Total", "₹8,200.00");
    await button("Save draft").click();
    await button("Mark as issued").click();
    expect(await page.getByRole("dialog").evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
    await button("Confirm").click();
    await page.getByText("Invoice issued.", { exact: true }).waitFor();
    const invoice = await Invoice.findOne({ tenantId: currentTenant.id, customerId: customer.id });
    const alternate = await Invoice.create({ tenantId: currentTenant.id, customerId: customer.id,
      invoiceNumber: "M11-SIMILAR", issueDate: "2025-05-01", dueDate: "2025-05-25",
      totalPaise: 820000, subtotalPaise: 820000, status: "unpaid" });

    await preview();
    await amount("Valid", "2");
    await amount("Duplicates", "1");
    await amount("Invalid", "1");
    await page.route(importRoute, (route) => route.fulfill({
      status: 503, json: { success: false, message: "CSV upload temporarily unavailable" }
    }));
    await button("Confirm import").click();
    await page.getByText("CSV upload temporarily unavailable", { exact: true }).waitFor();
    await page.unroute(importRoute);
    const accepted = page.waitForResponse((response) => importRoute(response.url()) && response.status() === 202);
    await button("Confirm import").click();
    await accepted;
    await nav("Dashboard").click();
    await nav("Job history").click();
    await page.getByText("2 imported · 1 invalid · 1 duplicates · 2 skipped", { exact: true }).waitFor();
    await preview();
    await amount("Duplicates", "3");
    expect(await button("Confirm import").count()).toBe(0);
    expect(await Transaction.countDocuments({ tenantId: currentTenant.id })).toBe(2);

    await nav("Reconciliation").click();
    await page.getByRole("button", { name: /M11 Example Customer/ }).click();
    await button("Run recent batch").click();
    await page.getByText(/credits processed/).waitFor();
    await page.getByText(/Ambiguous/).first().waitFor();
    await page.getByText("Outstanding amount matches available funds", { exact: true }).first().waitFor();
    expect(await Invoice.findById(invoice.id)).toMatchObject({ paidPaise: 0 });
    await page.getByRole("article").filter({ hasText: alternate.invoiceNumber })
      .getByRole("button", { name: "Reject match", exact: true }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("Incorrect synthetic candidate");
    await button("Confirm decision").click();
    await page.getByText("Match rejected.", { exact: true }).waitFor();
    await button("Select another invoice").click();
    await page.getByLabel("Eligible invoice").selectOption(invoice.id);
    await page.getByLabel("Allocation amount (₹)", { exact: true }).fill("8200");
    const allocationRoute = rootRoute("/api/allocations");
    await page.route(allocationRoute, (route) => route.fulfill({
      status: 409, json: { success: false, message: "Balances changed. Refresh and try again." }
    }));
    await button("Confirm allocation").click();
    await page.getByText("Balances changed. Refresh and try again.", { exact: true }).waitFor();
    expect(await Invoice.findById(invoice.id)).toMatchObject({ paidPaise: 0 });
    await page.unroute(allocationRoute);
    await button("Confirm allocation").click();
    await page.getByText("Payment allocated.", { exact: true }).waitFor();
    expect(await Invoice.findById(invoice.id)).toMatchObject({ paidPaise: 820000, status: "paid" });
    expect(await Invoice.findById(alternate.id)).toMatchObject({ paidPaise: 0 });

    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await visit("/reports");
      await expectHeading("Financial reports");
      await page.getByLabel("Report type", { exact: true }).selectOption("transactions");
      await page.getByRole("table").waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await button("Menu").press("Enter");
    await nav("Dashboard").press("Enter");
    await expectHeading("Financial dashboard");
    await page.getByText("Imported transactions", { exact: true }).waitFor();
    await button("Menu").press("Enter");
    await nav("Customers").waitFor();
    const user = await User.findOne({ email });
    const now = Math.floor(Date.now() / 1000);
    const expired = jwt.sign({ userId: user.id, tenantId: currentTenant.id, role: "owner", iat: now - 3600, exp: now - 1 },
      process.env.JWT_SECRET, { algorithm: "HS256" });
    await page.evaluate((token) => sessionStorage.setItem("auth_token", token), expired);
    await nav("Customers").press("Enter");
    await expectHeading("Login");
    expect(await page.evaluate(() => sessionStorage.getItem("auth_token"))).toBeNull();
    await login(page, secondName);
    await button(secondName).click();
    await button("Sign out").click();
    await expectHeading("Login");
  } finally {
    await site.close();
  }
}

module.exports = { verifyReliabilityBrowser };
