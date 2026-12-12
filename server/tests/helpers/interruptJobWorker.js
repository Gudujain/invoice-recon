const mongoose = require("mongoose");
const BackgroundJob = require("../../src/models/BackgroundJob");
const { startWorker } = require("../../src/services/backgroundJob.processor");

async function main() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const update = BackgroundJob.updateOne.bind(BackgroundJob);
  BackgroundJob.updateOne = (filter, changes, options) => {
    if (changes.$max?.progress) {
      process.send("rows-written");
      return new Promise(() => {});
    }
    return update(filter, changes, options);
  };
  startWorker({ lockDuration: 1200, stalledInterval: 500 });
}

main().catch(() => process.exit(1));
