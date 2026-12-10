const path = require("node:path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");

// Add future test or seed database names here only after explicit approval.
const approvedDatabases = new Set(["invoice_recon_a_dev", "invoice_recon_b_dev"]);

function isSeedSafeDatabase(name) {
  return approvedDatabases.has(name) && /_(dev|test|seed)$/.test(name);
}

function getDatabaseName(uri) {
  // A MongoDB URI may have multiple hosts, which URL cannot always parse.
  const match = /^mongodb(?:\+srv)?:\/\/[^/?#]+\/([^/?#]+)(?:\?[^#]*)?$/.exec(uri);
  if (!match) return undefined;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
}

async function connectSafely({ confirmedDatabase } = {}) {
  dotenv.config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

  const { NODE_ENV, ALLOW_SEED, MONGO_URI } = process.env;
  if (NODE_ENV === "production") {
    throw new Error("Seed scripts cannot run in production.");
  }
  if (ALLOW_SEED !== "true") {
    throw new Error("Seed scripts require ALLOW_SEED=true.");
  }
  if (!MONGO_URI?.trim()) {
    throw new Error("Seed scripts require MONGO_URI.");
  }

  const dbName = getDatabaseName(MONGO_URI);
  if (!isSeedSafeDatabase(dbName)) {
    throw new Error("MONGO_URI must explicitly select an approved seed database.");
  }
  if (confirmedDatabase !== undefined && confirmedDatabase !== dbName) {
    throw new Error("The confirmed database does not match the configured seed database.");
  }
  if (confirmedDatabase !== undefined && !["development", "test"].includes(NODE_ENV)) {
    throw new Error("A confirmed seed requires NODE_ENV=development or test.");
  }

  const { connection } = mongoose;
  if (connection.readyState !== mongoose.STATES.disconnected) {
    throw new Error("Seed scripts require a disconnected Mongoose connection.");
  }

  const models = Object.values(connection.models);
  if (models.some(({ schema }) => {
    const { autoCreate, autoIndex, autoSearchIndex } = schema.options;
    return autoCreate || autoIndex || autoSearchIndex;
  })) {
    throw new Error("Seed models must leave automatic collection and index creation disabled or unset.");
  }

  let failureMessage = "Could not connect to the approved seed database.";
  try {
    await mongoose.connect(MONGO_URI, {
      dbName,
      autoCreate: false,
      autoIndex: false,
      autoSearchIndex: false
    });
    if (connection.name !== dbName || !isSeedSafeDatabase(connection.name)) {
      failureMessage = "The connected database does not match the approved seed database.";
      throw new Error(failureMessage);
    }

    failureMessage = "Could not create indexes on the approved seed database.";
    // Model.init() may have already run with automatic indexing disabled.
    for (const model of models) {
      await model.createIndexes();
    }
    return connection;
  } catch {
    try {
      await mongoose.disconnect();
    } catch {
      throw new Error(`${failureMessage} Could not close the Mongoose connection.`);
    }
    throw new Error(failureMessage);
  }
}

module.exports = { connectSafely, isSeedSafeDatabase };
