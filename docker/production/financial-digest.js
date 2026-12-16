const { createHash } = require("node:crypto");
try {
  const password = encodeURIComponent(process.env.MONGO_INITDB_ROOT_PASSWORD);
  const connection = new Mongo(`mongodb://invoice_admin:${password}@127.0.0.1:27017/admin?directConnection=true`);
  const database = connection.getDB("invoice_recon");
  for (const name of ["tenants", "customers", "invoices", "transactions", "payment_allocations", "match_reviews", "audit_logs", "backgroundjobs"]) {
    const checksum = createHash("sha256");
    let count = 0;
    for (const document of database.getCollection(name).find().sort({ _id: 1 })) {
      checksum.update(EJSON.stringify(document, { relaxed: false }) + "\n");
      count++;
    }
    print(`${name} ${count} ${checksum.digest("hex")}`);
  }
} catch {
  print("Could not verify financial archive contents.");
  quit(1);
}
