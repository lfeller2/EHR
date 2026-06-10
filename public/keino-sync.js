/*
 * keino-sync.js — generic module persistence for the Keino demo.
 *
 * ADDITIVE overlay, loaded after index.html's code. Persists module datasets
 * to the server's generic store (GET /api/store, PUT /api/store/:key) using
 * the same pattern as keino-pa.js:
 *
 *   1. On load, saved data replaces each seed dataset IN PLACE (same
 *      array identity), so all Keino code that closed over it sees the saved
 *      data. The module's renderers are then refreshed.
 *   2. A watcher snapshots each dataset every 2 seconds and PUTs only the
 *      ones that changed — capturing every mutation path in the UI without
 *      modifying Keino's own code.
 *
 * Currently registered: infusion suite (chairs) and messaging (messagesData).
 * To wire another module later, add one entry to MODULES below.
 */
(function () {
  "use strict";

  // Bridge the main script's const declarations onto window.
  try {
    if (typeof chairs === "object" && chairs) window.chairs = chairs;
  } catch (e) {}
  try {
    if (typeof messagesData === "object" && messagesData) window.messagesData = messagesData;
  } catch (e) {}
  try {
    if (typeof inventory === "object" && inventory) window.inventory = inventory;
  } catch (e) {}
  try {
    if (typeof claimsData === "object" && claimsData) window.claimsData = claimsData;
  } catch (e) {}
  try {
    if (typeof billingData === "object" && billingData) window.billingData = billingData;
  } catch (e) {}
  try {
    if (typeof paymentPlans === "object" && paymentPlans) window.paymentPlans = paymentPlans;
  } catch (e) {}
  try {
    if (typeof recentTrans === "object" && recentTrans) window.recentTrans = recentTrans;
  } catch (e) {}
  try {
    if (typeof usersData === "object" && usersData) window.usersData = usersData;
  } catch (e) {}

  var MODULES = [
    {
      key: "chairs",
      label: "Infusion schedule",
      get: function () { return window.chairs; },
      renderers: ["renderSchedule", "renderDayInfusion", "renderHomeInfusion"],
    },
    {
      key: "messagesData",
      label: "Messages",
      get: function () { return window.messagesData; },
      renderers: ["renderMessages", "updateMsgBadge", "renderStaffMessages"],
    },
    {
      key: "inventory",
      label: "Inventory",
      get: function () { return window.inventory; },
      renderers: ["renderInventory"],
    },
    {
      key: "claimsData",
      label: "Claims",
      get: function () { return window.claimsData; },
      renderers: ["renderClaims"],
    },
    {
      key: "billingData",
      label: "Billing",
      get: function () { return window.billingData; },
      renderers: ["renderBilling"],
    },
    {
      key: "paymentPlans",
      label: "Payment plans",
      get: function () { return window.paymentPlans; },
      renderers: ["renderBilling"],
    },
    {
      key: "recentTrans",
      label: "Recent transactions",
      get: function () { return window.recentTrans; },
      renderers: ["renderBilling"],
    },
    {
      key: "usersData",
      label: "Users",
      get: function () { return window.usersData; },
      renderers: ["renderUsers"],
    },
  ];

  var lastSnap = {};      // key -> last persisted JSON snapshot
  var failedOnce = false; // avoid repeating the connection alert every tick

  function snap(mod) {
    try {
      var d = mod.get();
      return d ? JSON.stringify(d) : null;
    } catch (e) {
      return null;
    }
  }

  function refresh(mod) {
    mod.renderers.forEach(function (name) {
      if (typeof window[name] === "function") {
        try { window[name](); } catch (e) {}
      }
    });
  }

  // --- Load: replace seed contents in place, then re-render --------------------
  function load() {
    fetch("/api/store")
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (saved) {
        MODULES.forEach(function (mod) {
          var live = mod.get();
          var data = saved[mod.key];
          if (!live || !Array.isArray(data)) return;
          live.length = 0;
          data.forEach(function (x) { live.push(x); });
          refresh(mod);
        });
      })
      .catch(function () { /* backend down — keep seed data */ })
      .then(function () {
        MODULES.forEach(function (mod) { lastSnap[mod.key] = snap(mod); });
        startWatcher();
      });
  }

  // --- Watch: persist whichever datasets changed --------------------------------
  function startWatcher() {
    setInterval(function () {
      MODULES.forEach(function (mod) {
        var s = snap(mod);
        if (s === null || s === lastSnap[mod.key]) return;
        lastSnap[mod.key] = s;
        persist(mod, s);
      });
    }, 2000);
  }

  function persist(mod, body) {
    fetch("/api/store/" + encodeURIComponent(mod.key), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: body,
    })
      .then(function (r) {
        if (!r.ok) throw new Error("save failed");
        failedOnce = false;
        toast(mod.label + " saved to database.");
      })
      .catch(function () {
        lastSnap[mod.key] = null; // retry on the next tick once the backend is back
        if (!failedOnce) {
          failedOnce = true;
          alert("Could not save " + mod.label.toLowerCase() + " to the server. Is the backend running?");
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
