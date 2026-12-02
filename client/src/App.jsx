import { useEffect, useState } from "react";
import API from "./api/axios";
import "./App.css";

function App() {
  const [status, setStatus] = useState("Checking backend...");
  const [error, setError] = useState("");

  useEffect(() => {
    const checkBackend = async () => {
      try {
        const response = await API.get("/health");
        setStatus(response.data.message);
      } catch (err) {
        setStatus("Backend connection failed");
        setError(err.message);
      }
    };

    checkBackend();
  }, []);

  return (
    <div className="app">
      <h1>Invoice Reconciliation Engine</h1>
      <p>Manage invoices and reconcile payments in one place.</p>

      <div className="status">
        <h2>Backend Connection</h2>
        <p>{status}</p>
        {error && <p>{error}</p>}
      </div>
    </div>
  );
}

export default App;
