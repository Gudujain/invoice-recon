const mongoose = require("mongoose");
const { databaseUri } = require("./runtime");

const connectDB = async () => {
  const uri = databaseUri();
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 }).catch(() => {
    throw new Error("MongoDB connection failed. Check reachability and credentials.");
  });
};

module.exports = connectDB;
