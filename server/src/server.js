
const path = require("path");

// Load environment variables from server/.env
require("dotenv").config({
    path: path.resolve(__dirname, "../.env")
});

const app = require("./app");
const connectDB = require("./config/db");

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    await connectDB();

    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
};

startServer();
