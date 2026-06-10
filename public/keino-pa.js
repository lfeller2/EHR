/*
 * keino-pa.js — PA Dashboard persistence for the Keino demo.
 *
 * ADDITIVE overlay, loaded after index.html's code. Persists the prior-auth
 * data (paData array + paThreads authorization-thread object) to the server's
 * generic store (GET /api/store, PUT /api/store/:key).
 *
 * How it works:
 *   1. On load it fetches the store. Saved paData/paThreads replace the seed
 *      contents IN PLACE (same array/object identity), so every function in
 *      Keino that closed over them sees the saved data. Then the dashboard is
 *      re-rendered.
 *   2. A watcher snapshots both structures every 2 seconds and PUTs them when
 *      anything changed — so every mutation path in the UI (status changes,
 *      readyToSchedule toggles, new threads, renewals…) is captured without
 *      modifying Keino's own code.
 */
(function () {
  "use strict";

  // Bridge the main script's const declarations onto window.
  try {
    if (typeof paData === "object" && paData) window.paData = paData;
  } catch (e) {}
  try {
    if (typeof paThreads === "object" && paThreads) window.paThreads = paThreads;
  } catch (e) {}

  var last = null;       // last persisted snapshot
  var failedOnce = false; // avoid repeating the connection alert every 2s

  function snapshot() {
    try {
      return JSON.stringify({
        paData: window.paData || null,
        paThreads: window.paThreads || null,
      });
    } catch (e) {
      return null;
    }
  }

  // --- Load: replace seed contents in place, then re-render -------------------
  function load() {
    fetch("/api/store")
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (saved) {
        if (Array.isArray(saved.paData) && window.paData) {
          window.paData.length = 0;
          saved.paData.forEach(function (x) { window.paData.push(x); });
        }
        if (saved.paThreads && typeof saved.paThreads === "object" && window.paThreads) {
          Object.keys(window.paThreads).forEach(function (k) { delete window.paThreads[k]; });
          Object.keys(saved.paThreads).forEach(function (k) { window.paThreads[k] = saved.paThreads[k]; });
        }
        if (typeof window.renderPA === "function") {
          try { window.renderPA(); } catch (e) {}
        }
      })
      .catch(function () { /* backend down — keep seed data */ })
      .then(function () {
        last = snapshot();
        startWatcher();
      });
  }

  // --- Watch: persist whenever something changed ------------------------------
  function startWatcher() {
    setInterval(function () {
      var s = snapshot();
      if (s === null || s === last) return;
      last = s;
      persist();
    }, 2000);
  }

  function put(key, data) {
    return fetch("/api/store/" + encodeURIComponent(key), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }).then(function (r) {
      if (!r.ok) throw new Error("save failed");
    });
  }

  function persist() {
    Promise.all([
      put("paData", window.paData || []),
      put("paThreads", window.paThreads || {}),
    ])
      .then(function () {
        failedOnce = false;
        toast("PA changes saved to database.");
      })
      .catch(function () {
        last = null; // retry on the next tick once the backend is back
        if (!failedOnce) {
          failedOnce = true;
          alert("Could not save PA changes to the server. Is the backend running?");
        }
      });
  }

  function toast(msg) {
    var t = document.createElement("div");
    t.textContent = msg;
    t.style.cssText =
      "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);" +
      "background:#2B323C;color:#fff;padding:10px 18px;border-radius:8px;" +
      "font-family:Inter,sans-serif;font-size:13px;z-index:9999;box-shadow:0 4px 16px rgba(0,0,0,.25);";
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", load);
  } else {
    load();
  }
})();
