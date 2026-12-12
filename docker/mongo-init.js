const uri = "mongodb://mongo:27017/admin?directConnection=true&serverSelectionTimeoutMS=1000";
let admin;
for (let attempt = 0; attempt < 45; attempt++) {
  try {
    const candidate = new Mongo(uri).getDB("admin");
    if (candidate.runCommand({ ping: 1 }).ok) {
      admin = candidate;
      break;
    }
  } catch {
    admin = undefined;
  }
  sleep(1000);
}
if (!admin) throw new Error("MongoDB did not become reachable.");

try {
  admin.runCommand({ replSetGetConfig: 1 });
} catch (error) {
  if (error.code !== 94) throw error;
  try {
    admin.runCommand({ replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: "mongo:27017" }] } });
  } catch (initError) {
    if (initError.code !== 23) throw initError;
  }
}
print("Local replica set configuration exists.");
