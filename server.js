// server.js — Express backend for the Keino demo.
// Serves the Keino front-end (public/) and a small JSON API that persists
// patient records to Postgres.

const path = require("path");
const express = require("express");
const { pool, initSchema } = require("./db");

const app = express();
const PORT = process.env.PORT || 8080;

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

// Health check — DigitalOcean App Platform uses this to confirm the app is up.
app.get("/health", (_req, res) => res.json({ status: "ok" }));

// Return all saved patients as an object keyed by id:  { pt1: {...}, pt2: {...} }
// The front-end merges these over its seed data so saved edits survive reloads.
app.get("/api/patients", async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT id, data FROM patients");
    const out = {};
    for (const row of rows) out[row.id] = row.data;
    res.json(out);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load patients." });
  }
});

// Create or update one patient (upsert) by id.
app.put("/api/patients/:id", async (req, res) => {
  const id = req.params.id;
  const data = req.body;

  if (!id || !data || typeof data !== "object") {
    return res.status(400).json({ error: "A patient id and data object are required." });
  }

  try {
    await pool.query(
      `INSERT INTO patients (id, data, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (id) DO UPDATE
         SET data = EXCLUDED.data, updated_at = now()`,
      [id, data]
    );
    res.json({ ok: true, id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to save patient." });
  }
});

// Return everything in the generic store as { key: data, ... }.
// Module overlays (e.g. keino-pa.js) merge these over their seed data on load.
app.get("/api/store", async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT key, data FROM store");
    const out = {};
    for (const row of rows) out[row.key] = row.data;
    res.json(out);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load store." });
  }
});

// Create or update one store entry (upsert) by key.
app.put("/api/store/:key", async (req, res) => {
  const key = req.params.key;
  const data = req.body;

  if (!key || data === undefined) {
    return res.status(400).json({ error: "A key and a JSON body are required." });
  }

  try {
    await pool.query(
      `INSERT INTO store (key, data, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE
         SET data = EXCLUDED.data, updated_at = now()`,
      [key, JSON.stringify(data)]
    );
    res.json({ ok: true, key });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to save store entry." });
  }
});

// Start the server after the table is ready.
initSchema()
  .then(() => {
    app.listen(PORT, () => console.log(`Keino demo running on port ${PORT}`));
  })
  .catch((err) => {
    console.error("Could not initialize database:", err);
    process.exit(1);
  });
