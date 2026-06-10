/*
 * keino-copay.js — Copay Assistance persistence for the Keino demo.
 *
 * ADDITIVE overlay, loaded after index.html's code and keino-data.js.
 * The Patient Registration → Copay Assistance form (rCopay* inputs) was a
 * static mock — nothing loaded or saved it. This file:
 *
 *   1. Fills the form from patientData[id].copayAssist whenever a patient is
 *      opened (blank if not enrolled).
 *   2. Adds "💾 Save Copay Program" and "Remove enrollment" buttons that write
 *      the form into the patient record and persist via PUT /api/patients/:id.
 *
 * Because copayAssist lives on the patient record, it also rides along with
 * normal Save Chart saves and reloads via keino-data.js's startup merge.
 */
(function () {
  "use strict";

  // Defensive bridge (keino-data.js already does this; harmless to repeat).
  try {
    if (typeof patientData === "object" && patientData) window.patientData = patientData;
  } catch (e) {}

  // Form input id -> field on patientData[id].copayAssist
  var COPAY_FIELDS = {
    rCopayProgram: "program",
    rCopayDrug: "drug",
    rCopayId: "memberId",
    rCopayGroup: "groupBin",
    rCopayMax: "maxBenefit",
    rCopayRemain: "remaining",
    rCopayExp: "expires",
    rCopayPhone: "phone",
    rCopayFax: "fax",
    rCopayNotes: "notes",
  };

  var curId = null;

  // --- Fill the form whenever a patient is opened -----------------------------
  var _prevPopulate = window.populateProfile;
  if (typeof _prevPopulate === "function") {
    window.populateProfile = function (id) {
      curId = id;
      var ret = _prevPopulate.apply(this, arguments);
      try { fillForm(); } catch (e) {}
      return ret;
    };
  }

  function fillForm() {
    var rec = window.patientData && curId ? window.patientData[curId] : null;
    var cp = (rec && rec.copayAssist) || {};
    Object.keys(COPAY_FIELDS).forEach(function (inputId) {
      var el = document.getElementById(inputId);
      if (el && "value" in el) el.value = cp[COPAY_FIELDS[inputId]] || "";
    });
  }

  function collectForm() {
    var cp = {};
    var any = false;
    Object.keys(COPAY_FIELDS).forEach(function (inputId) {
      var el = document.getElementById(inputId);
      var v = el && "value" in el ? String(el.value).trim() : "";
      cp[COPAY_FIELDS[inputId]] = v;
      if (v) any = true;
    });
    return any ? cp : null;
  }

  // --- Save / Remove buttons ---------------------------------------------------
  function addButtons() {
    var pane = document.getElementById("sub-copay");
    if (!pane || document.getElementById("copay-save-btn")) return;
    var section = pane.querySelector(".reg-section") || pane;

    var row = document.createElement("div");
    row.style.cssText = "display:flex;justify-content:flex-end;gap:8px;margin-top:14px;";

    var remove = document.createElement("button");
    remove.id = "copay-clear-btn";
    remove.className = "ai-btn ai-btn-ghost";
    remove.style.cssText = "font-size:11px;color:#c0392b;";
    remove.textContent = "Remove enrollment";
    remove.onclick = guard(removeEnrollment);

    var save = document.createElement("button");
    save.id = "copay-save-btn";
    save.className = "ai-btn ai-btn-green";
    save.style.cssText = "font-size:11px;";
    save.textContent = "💾 Save Copay Program";
    save.onclick = guard(saveCopay);

    row.appendChild(remove);
    row.appendChild(save);
    section.appendChild(row);
  }

  function requireOpenPatient() {
    if (!curId) curId = window.__keinoCurrentId || null;
    if (!curId || !(window.patientData || {})[curId]) {
      alert("Open a patient first (new patients: Save Chart once, then enroll).");
      return null;
    }
    return window.patientData[curId];
  }

  function saveCopay() {
    var rec = requireOpenPatient();
    if (!rec) return;

    var cp = collectForm();
    if (!cp) {
      alert("The form is empty — fill in at least the program name, or use “Remove enrollment” to clear a saved program.");
      return;
    }
    if (!cp.program) {
      alert("Program Name is required.");
      return;
    }

    rec.copayAssist = cp;
    persist("Copay program saved to database.");
  }

  function removeEnrollment() {
    var rec = requireOpenPatient();
    if (!rec) return;

    var hadSaved = !!rec.copayAssist;
    if (hadSaved && !confirm("Remove this patient's copay assistance enrollment? The saved program details will be deleted.")) {
      return;
    }
    delete rec.copayAssist;
    fillForm(); // clears the inputs
    if (hadSaved) persist("Enrollment removed; chart saved to database.");
  }

  // --- Persist the whole patient record (same endpoint as Save Chart) --------
  function persist(msg) {
    var rec = window.patientData && window.patientData[curId];
    if (!rec) return;
    fetch("/api/patients/" + encodeURIComponent(curId), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rec),
    })
      .then(function (r) {
        if (!r.ok) throw new Error("save failed");
        toast(msg);
      })
      .catch(function () {
        alert("Could not save to the server. Is the backend running?");
      });
  }

  // Surface unexpected errors as alerts (dev tools may be blocked).
  function guard(fn) {
    return function () {
      try { return fn.apply(this, arguments); }
      catch (err) {
        alert("Something went wrong: " + (err && err.message ? err.message : err));
      }
    };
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
    document.addEventListener("DOMContentLoaded", addButtons);
  } else {
    addButtons();
  }
})();
