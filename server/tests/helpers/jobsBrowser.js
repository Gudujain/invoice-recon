const { once } = require("node:events");
const path = require("node:path");
const express = require("express");
const app = require("../../src/app");

async function openBrowser() {
  const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH);
  const dist = path.resolve(__dirname, "../../../client/dist");
  const site = express();
  site.use((req, res, next) => req.path.startsWith("/api/") ? app(req, res) : next());
  site.use(express.static(dist));
  site.get("/{*path}", (_req, res) => res.sendFile(path.join(dist, "index.html")));
  const server = site.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  let browser;
  async function close() {
    try {
      await browser?.close();
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
  try {
    browser = await chromium.launch({ executablePath: process.env.EDGE_BIN, headless: true });
    return { browser, close, url };
  } catch (error) {
    await close();
    throw error;
  }
}

module.exports = { openBrowser };
