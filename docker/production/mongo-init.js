function waitFor(description, operation) {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const result = operation();
      if (result) return result;
    } catch {
      // The final server or its primary election may still be starting.
    }
    sleep(1000);
  }
  throw new Error(description);
}

try {
  if (!/^[0-9a-f]{64,}$/i.test(process.env.MONGO_APP_PASSWORD)) throw new Error("Invalid application credential format.");
  const adminPassword = encodeURIComponent(process.env.MONGO_ADMIN_PASSWORD);
  const uri = `mongodb://invoice_admin:${adminPassword}@mongo:27017/admin?directConnection=true&serverSelectionTimeoutMS=1000`;
  const admin = waitFor("Authenticated MongoDB did not become reachable.", () => {
    const candidate = new Mongo(uri).getDB("admin");
    return candidate.runCommand({ connectionStatus: 1 }).authInfo.authenticatedUsers.length ? candidate : null;
  });

  const status = admin.runCommand.bind(admin);
  try {
    status({ replSetGetConfig: 1 });
  } catch (error) {
    if (error.code !== 94) throw error;
    status({ replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: "mongo:27017" }] } });
  }
  waitFor("MongoDB did not elect a primary.", () => status({ hello: 1 }).isWritablePrimary);

  const application = admin.getSiblingDB("invoice_recon");
  if (!application.getUser("invoice_app")) {
    application.createUser({
      user: "invoice_app",
      pwd: process.env.MONGO_APP_PASSWORD,
      roles: [{ role: "readWrite", db: "invoice_recon" }]
    });
  }
  const appPassword = encodeURIComponent(process.env.MONGO_APP_PASSWORD);
  const app = new Mongo(`mongodb://invoice_app:${appPassword}@mongo:27017/invoice_recon?replicaSet=rs0&serverSelectionTimeoutMS=3000`);
  app.getDB("invoice_recon").getCollectionNames();
  print("Authenticated replica set and application user are ready.");
} catch {
  print("MongoDB production initialization failed. Check replica status and provisioned credentials.");
  quit(1);
}
