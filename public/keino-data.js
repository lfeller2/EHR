/*
 * keino-data.js — persistence layer for the Keino demo.
 *
 * This file is ADDITIVE. It loads after Keino's own code and overrides a few
 * functions so the Patient Registration → Demographics screen actually saves to
 * and loads from the database:
 *
 *   1. On page load it fetches saved patients (GET /api/patients) and merges
 *      them over the built-in seed data, so saved edits/new patients survive a
 *      reload. New patients are also added to the searchable patient list.
 *   2. saveProfile() writes the demographics + insurance fields to the server
 *      (PUT /api/patients/:id) — creating a NEW record when you used
 *      "+ New Patient", or updating the open one otherwise.
 *   3. "+ New Patient" + Save assigns an id and MRN, persists, and makes the
 *      patient findable in the patient search list.
 *
 * Scope: Demographics + Current Insurance editable fields. Therapy history,
 * copay assistance, etc. are display-only for now — next screens to wire.
 */
(function () {
  "use strict";

  // Keino's main script declares patientData/patientDB with `const`, which does
  // NOT create window.patientData / window.patientDB. Classic scripts share the
  // global lexical scope, so we can see the bindings here — bridge them onto
  // window so the rest of this file (which uses window.*) works.
  try {
    if (typeof patientData === "object" && patientData) window.patientData = patientData;
  } catch (e) {}
  try {
    if (typeof patientDB === "object" && patientDB) window.patientDB = patientDB;
  } catch (e) {}

  // Map each editable input id -> the patientData field it holds.
  var FIELD_MAP = {
    "pf-last": "last",
    "pf-first": "first",
    "pf-dob": "dob",
    "pf-sex": "ageSex",
    "pf-mrn": "mrn",
    "pf-pref-name": "prefName",
    "pf-pronouns": "pronouns",
    "pf-language": "language",
    "pf-interpreter": "interpreter",
    "pf-race": "race",
    "pf-ethnicity": "ethnicity",
    "pf-marital": "marital",
    "pf-employer": "employer",
    "pf-street": "street",
    "pf-apt": "apt",
    "pf-city": "city",
    "pf-state": "stateCode",
    "pf-zip": "zip",
    "pf-phone-mobile": "phoneMobile",
    "pf-phone-home": "phoneHome",
    "pf-email": "email",
    "pf-pref-contact": "prefContact",
    "pf-pcp": "pcp",
    "pf-ref": "refMD",
    "pf-pharmacy": "pharmacy",
    "pf-pharmacy-phone": "pharmacyPhone",
    "pf-nok-name": "nokName",
    "pf-nok-rel": "nokRel",
    "pf-nok-phone": "nokPhone",
    "pf-nok-alt": "nokAlt",
    "pf-nok-hipaa": "nokHIPAA",
    // Current Insurance (now editable)
    "pf-ins-payer": "insurance",
    "pf-ins-plan": "planName",
    "pf-ins-member": "memberId",
    "pf-ins-group": "groupNum",
    "pf-ins-type": "planType",
    "pf-ins-eff": "insEffDate",
    "pf-ins-copay": "insCopay",
    "pf-ins-phone": "insPhone",
    "pf-ins-dist": "distribution",
  };

  // --- Track current patient + new-vs-existing mode --------------------------
  var _origPopulate = window.populateProfile;
  if (typeof _origPopulate === "function") {
    window.populateProfile = function (id) {
      window.__keinoCurrentId = id; // viewing an existing patient
      window.__keinoNewMode = false;
      var ret = _origPopulate.apply(this, arguments);
      // Keep "Plan Name" distinct from "Primary Payer". Keino's own code shows
      // the payer in both; once a plan name is saved we show it on its own.
      var rec = (window.patientData && window.patientData[id]) || {};
      var planEl = document.getElementById("pf-ins-plan");
      if (planEl && "value" in planEl) {
        planEl.value =
          rec.planName != null && rec.planName !== ""
            ? rec.planName
            : rec.insurance || "";
      }
      return ret;
    };
  }

  var _origNewPatient = window.newPatient;
  if (typeof _origNewPatient === "function") {
    window.newPatient = function () {
      var r = _origNewPatient.apply(this, arguments);
      window.__keinoCurrentId = null; // unsaved new patient
      window.__keinoNewMode = true;
      return r;
    };
  }

  // --- Helpers ---------------------------------------------------------------
  // Read the editable fields into a record object.
  function collectFields(rec) {
    rec = rec || {};
    Object.keys(FIELD_MAP).forEach(function (inputId) {
      var el = document.getElementById(inputId);
      if (el && "value" in el) rec[FIELD_MAP[inputId]] = el.value;
    });
    if (rec.first || rec.last) {
      rec.name = ((rec.first || "") + " " + (rec.last || "")).trim();
    }
    if (rec.name) {
      rec.initials = rec.name
        .split(" ")
        .map(function (s) { return s[0]; })
        .join("")
        .slice(0, 2)
        .toUpperCase();
    }
    return rec;
  }

  // Next free "ptN" id, considering seed + already-saved patients.
  function nextPatientId() {
    var max = 0;
    Object.keys(window.patientData || {}).forEach(function (k) {
      var m = /^pt(\d+)$/.exec(k);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return "pt" + (max + 1);
  }

  // Generate a sequential MRN if the field was left blank.
  function nextMrn() {
    var max = 0;
    var scan = function (mrn) {
      var m = /(\d+)\s*$/.exec(mrn || "");
      if (m) max = Math.max(max, parseInt(m[1], 10));
    };
    (window.patientDB || []).forEach(function (p) { scan(p.mrn); });
    Object.keys(window.patientData || {}).forEach(function (k) {
      scan(window.patientData[k].mrn);
    });
    return "MRN-" + String(max + 1).padStart(5, "0");
  }

  // Add or update an entry in the searchable patient list (patientDB).
  function upsertPatientDB(rec) {
    if (!window.patientDB || !rec || !rec.mrn) return;
    var existing = window.patientDB.find(function (p) { return p.mrn === rec.mrn; });
    var row = existing || {};
    row.name = rec.name || row.name;
    row.mrn = rec.mrn;
    row.dob = rec.dob || row.dob || "";
    row.insurance = rec.insurance || row.insurance || "";
    row.phone = rec.phoneMobile || row.phone || "";
    if (!existing) window.patientDB.push(row);
  }

  function refreshPatientList() {
    if (typeof window.renderChartPatientList === "function") {
      try { window.renderChartPatientList(); } catch (_) {}
    }
  }

  // --- Save: create a new record or update the open one ----------------------
  // Wrapped in try/catch so unexpected errors surface as an alert rather than
  // dying silently in the console (which may be blocked on managed machines).
  window.saveProfile = function () {
    try {
      saveProfileImpl();
    } catch (err) {
      alert("Save failed unexpectedly: " + (err && err.message ? err.message : err));
    }
  };

  function saveProfileImpl() {
    var isNew = window.__keinoNewMode || !window.__keinoCurrentId;
    var id, rec;

    if (isNew) {
      id = nextPatientId();
      rec = collectFields({});
      if (!rec.name) {
        alert("Enter at least a first or last name before saving.");
        return;
      }
      if (!rec.mrn) rec.mrn = nextMrn();
      window.patientData[id] = rec;
    } else {
      id = window.__keinoCurrentId;
      rec = window.patientData[id];
      if (!rec) {
        alert("Open a patient first, then edit and save.");
        return;
      }
      collectFields(rec);
      if (!rec.mrn) rec.mrn = nextMrn();
    }

    fetch("/api/patients/" + encodeURIComponent(id), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rec),
    })
      .then(function (r) {
        if (!r.ok) throw new Error("save failed");
        window.__keinoCurrentId = id;
        window.__keinoNewMode = false;
        upsertPatientDB(rec);
        refreshPatientList();
        var nameEl = document.getElementById("profile-header-name");
        var mrnEl = document.getElementById("profile-header-mrn");
        if (nameEl) nameEl.textContent = rec.name || "—";
        if (mrnEl) mrnEl.textContent = rec.mrn || "—";
        var mrnInput = document.getElementById("pf-mrn");
        if (mrnInput && "value" in mrnInput) mrnInput.value = rec.mrn || "";
        keinoToast(isNew ? "New patient saved (" + rec.mrn + ")." : "Chart saved to database.");
        if (typeof toggleProfileEdit === "function") toggleProfileEdit(true);
      })
      .catch(function () {
        alert("Could not save to the server. Is the backend running?");
      });
  }

  // --- Load: merge saved patients over the seed data on startup --------------
  function loadSavedPatients() {
    return fetch("/api/patients")
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (saved) {
        if (!window.patientData) return;
        Object.keys(saved).forEach(function (id) {
          window.patientData[id] = Object.assign(
            {},
            window.patientData[id] || {},
            saved[id]
          );
          // Make saved patients findable in the search list.
          upsertPatientDB(window.patientData[id]);
        });
        refreshPatientList();
        var cur = window.__keinoCurrentId;
        if (cur && window.patientData[cur] && _origPopulate) _origPopulate(cur);
      })
      .catch(function () {
        /* backend down — fall back to seed data silently */
      });
  }

  // --- Tiny non-blocking confirmation toast ----------------------------------
  function keinoToast(msg) {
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
    document.addEventListener("DOMContentLoaded", loadSavedPatients);
  } else {
    loadSavedPatients();
  }
})();
