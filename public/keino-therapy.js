/*
 * keino-therapy.js — Therapy History editing for the Keino demo.
 *
 * ADDITIVE overlay, loaded after index.html's code and keino-data.js.
 * Makes the Patient Registration → Therapy History screen editable:
 *
 *   1. "+ Add Therapy Episode" opens a real form (drug, dose, distribution,
 *      dates, outcome, reason, payer, infusion count) instead of a stub alert.
 *   2. Each row in the detail table gets ✎ edit / ✕ delete buttons.
 *   3. Every change re-renders the timeline + table and persists the whole
 *      patient record via PUT /api/patients/:id (same endpoint as Save Chart).
 *
 * Episodes live in patientData[id].therapyHistory, so they also ride along
 * with normal Save Chart saves and reload via keino-data.js's startup merge.
 */
(function () {
  "use strict";

  // Defensive bridge (keino-data.js already does this; harmless to repeat).
  try {
    if (typeof patientData === "object" && patientData) window.patientData = patientData;
  } catch (e) {}

  var STATUSES = [
    "active",
    "switched",
    "discontinued-ae",
    "discontinued-pnr",
    "discontinued-snr",
    "discontinued-patient",
    "discontinued-remission",
    "pap",
    "abandoned",
    "completed",
  ];

  var DISTRIBUTIONS = ["Oral", "SP — pharmacy", "B&B"];

  function label(s) {
    return typeof window.statusLabel === "function" ? window.statusLabel(s) : s;
  }

  // The patient whose therapy history is currently rendered.
  var curId = null;

  // --- Replacement renderer with a ROLLING axis -------------------------------
  // The original hard-coded the axis to 2020–2026 with "today" frozen at
  // 2026-04. This version computes the year range from the patient's actual
  // episodes and the real current date, then renders the same markup.
  var _origRender = window.renderTherapyHistory;

  function fnOr(name, fallback) {
    return typeof window[name] === "function" ? window[name] : fallback;
  }

  function nowYM() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }

  if (typeof _origRender === "function") {
    window.renderTherapyHistory = function (id) {
      if (id) curId = id;
      try {
        renderRolling(curId);
      } catch (e) {
        // Anything unexpected: fall back to the original fixed-axis renderer.
        _origRender.call(this, curId);
      }
      try { decorateTable(); } catch (e) {}
    };
  }

  function renderRolling(id) {
    var p = window.patientData && window.patientData[id];
    var rowsEl = document.getElementById("th-rows");
    var tbodyEl = document.getElementById("th-detail-body");
    if (!rowsEl || !tbodyEl) return;

    var statusLabel = fnOr("statusLabel", function (s) { return s; });
    var statusBadge = fnOr("statusBadge", statusLabel);
    var shortLabel = fnOr("shortLabel", function (t) { return (t.drug || "").split(" ")[0]; });
    var escapeAttr = fnOr("escapeAttr", function (s) { return String(s); });

    var eps = (p && p.therapyHistory) || [];
    var valid = eps.filter(function (t) { return /^\d{4}-\d{2}$/.test(t.start || ""); });

    if (!eps.length) {
      setAxisYears(new Date().getFullYear() - 6, new Date().getFullYear());
      rowsEl.innerHTML = '<div style="text-align:center;color:#95a5a6;font-size:12px;padding:24px 0;">No therapy episodes recorded.</div>';
      tbodyEl.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#95a5a6;padding:20px;">No therapy history.</td></tr>';
      return;
    }

    // --- Rolling range: earliest episode year → max(current year, latest end).
    var today = nowYM();
    var curYear = new Date().getFullYear();
    var minY = curYear, maxY = curYear;
    valid.forEach(function (t) {
      minY = Math.min(minY, parseInt(t.start.slice(0, 4), 10));
      if (t.end && /^\d{4}-\d{2}$/.test(t.end)) maxY = Math.max(maxY, parseInt(t.end.slice(0, 4), 10));
    });
    var TL_END_Y = Math.max(curYear, maxY);
    var TL_START_Y = Math.min(minY, TL_END_Y - 5); // keep at least a 6-year window
    var TOTAL_MONTHS = (TL_END_Y - TL_START_Y + 1) * 12;

    var monthIdx = function (ymStr) {
      var parts = ymStr.split("-");
      return (parseInt(parts[0], 10) - TL_START_Y) * 12 + (parseInt(parts[1], 10) - 1);
    };
    var todayIdx = Math.min(monthIdx(today), TOTAL_MONTHS);

    setAxisYears(TL_START_Y, TL_END_Y);

    rowsEl.innerHTML = eps.map(function (t) {
      var hasStart = /^\d{4}-\d{2}$/.test(t.start || "");
      var startM = hasStart ? Math.max(0, monthIdx(t.start)) : 0;
      var endM = t.end && /^\d{4}-\d{2}$/.test(t.end) ? Math.min(monthIdx(t.end), TOTAL_MONTHS) : todayIdx;
      if (endM < startM) endM = startM;
      var left = (startM / TOTAL_MONTHS * 100).toFixed(2);
      var width = Math.max(1.2, (endM - startM) / TOTAL_MONTHS * 100).toFixed(2);
      var tooltip = t.drug + " (" + (t.dose || "") + ") · " + (t.start || "?") + " → " + (t.end || "present") +
        " · " + statusLabel(t.status) + "\n" + (t.reason || "") + "\nPayer: " + (t.payer || "");
      return '' +
        '<div class="th-row">' +
          '<div class="th-row-label">' + t.drug + '<small>' + (t.dose || "") + '</small></div>' +
          '<div class="th-row-track">' +
            '<div class="th-bar s-' + t.status + '" style="left:' + left + '%;width:' + width + '%;" title="' +
              escapeAttr(tooltip) + '">' + shortLabel(t) + '</div>' +
          '</div>' +
        '</div>';
    }).join("");

    tbodyEl.innerHTML = eps.map(function (t) {
      var dist = t.distribution === "B&B" ? '<span class="badge badge-bnb">B&B</span>'
        : /^SP/.test(t.distribution || "") ? '<span class="badge badge-sp">' + t.distribution + '</span>'
        : '<span style="font-size:10px;color:#7f8c8d;">' + (t.distribution || "—") + '</span>';
      var dates = t.end ? (t.start + " → " + t.end) : (t.start + " → present");
      return '<tr>' +
        '<td><strong>' + t.drug + '</strong><br><span style="font-size:10px;color:#7f8c8d;">' + (t.dose || "") + '</span></td>' +
        '<td>' + dist + '</td>' +
        '<td style="white-space:nowrap;font-size:11px;">' + dates + '</td>' +
        '<td style="text-align:center;">' + (t.infusions != null ? t.infusions : "—") + '</td>' +
        '<td>' + statusBadge(t.status) + '</td>' +
        '<td style="font-size:11px;color:#5d6d7e;">' + (t.reason || "") + '</td>' +
        '<td style="font-size:11px;">' + (t.payer || "") + '</td>' +
      '</tr>';
    }).join("");
  }

  // Rewrite the year labels under the axis (flex space-between spreads them).
  function setAxisYears(startY, endY) {
    var el = document.querySelector("#patRegView .th-axis-years") ||
             document.querySelector(".th-axis-years");
    if (!el) return;
    var span = endY - startY;
    var step = span >= 12 ? 2 : 1; // avoid label crowding on very long histories
    var html = "";
    for (var y = startY; y <= endY; y += step) html += "<span>" + y + "</span>";
    if (step > 1 && (endY - startY) % step !== 0) html += "<span>" + endY + "</span>";
    el.innerHTML = html;
  }

  function episodes() {
    var p = window.patientData && curId ? window.patientData[curId] : null;
    if (!p) return null;
    if (!p.therapyHistory) p.therapyHistory = [];
    return p.therapyHistory;
  }

  // --- Per-row ✎ / ✕ buttons on the detail table ------------------------------
  function decorateTable() {
    var tbody = document.getElementById("th-detail-body");
    if (!tbody) return;
    var eps = episodes();
    if (!eps || !eps.length) return;

    var table = tbody.closest ? tbody.closest("table") : null;
    var hrow = table && table.querySelector("thead tr");
    if (hrow && !hrow.querySelector(".th-edit-col")) {
      var th = document.createElement("th");
      th.className = "th-edit-col";
      hrow.appendChild(th);
    }

    Array.prototype.forEach.call(tbody.rows || [], function (tr, i) {
      if (i >= eps.length || tr.querySelector(".th-row-actions")) return;
      var td = document.createElement("td");
      td.className = "th-row-actions";
      td.style.cssText = "white-space:nowrap;text-align:right;";

      var edit = document.createElement("button");
      edit.className = "ai-btn ai-btn-ghost";
      edit.style.cssText = "font-size:10px;padding:2px 8px;";
      edit.textContent = "✎";
      edit.title = "Edit episode";
      edit.onclick = guard(function () { openModal(i); });

      var del = document.createElement("button");
      del.className = "ai-btn ai-btn-ghost";
      del.style.cssText = "font-size:10px;padding:2px 8px;margin-left:4px;color:#c0392b;";
      del.textContent = "✕";
      del.title = "Delete episode";
      del.onclick = guard(function () { removeEpisode(i); });

      td.appendChild(edit);
      td.appendChild(del);
      tr.appendChild(td);
    });
  }

  // --- Rewire the stub "+ Add Therapy Episode" button -------------------------
  function rewireAddButton() {
    var pane = document.getElementById("sub-therapy");
    if (!pane) return;
    Array.prototype.forEach.call(pane.querySelectorAll("button"), function (b) {
      if (/Add Therapy Episode/.test(b.textContent || "")) {
        b.onclick = guard(function () {
          if (!curId) curId = window.__keinoCurrentId || null;
          if (!curId || !(window.patientData || {})[curId]) {
            alert("Open a patient first (new patients: Save Chart once, then add episodes).");
            return;
          }
          openModal(null);
        });
      }
    });
  }

  // --- Modal form --------------------------------------------------------------
  var modal = null;
  var fields = {};
  var editIndex = null; // null = adding

  function buildModal() {
    if (modal) return;
    modal = document.createElement("div");
    modal.style.cssText =
      "position:fixed;inset:0;background:rgba(43,50,60,.45);z-index:9998;" +
      "display:none;align-items:center;justify-content:center;font-family:Inter,sans-serif;";

    var card = document.createElement("div");
    card.style.cssText =
      "background:#fff;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.3);" +
      "padding:22px 24px;width:560px;max-width:94vw;max-height:90vh;overflow:auto;";

    var title = document.createElement("div");
    title.id = "the-modal-title";
    title.style.cssText = "font-size:15px;font-weight:700;color:#2B323C;margin-bottom:14px;";
    card.appendChild(title);

    var grid = document.createElement("div");
    grid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;";

    function addField(key, lbl, el, span2) {
      var wrap = document.createElement("label");
      wrap.style.cssText =
        "display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;color:#5d6d7e;" +
        (span2 ? "grid-column:1 / -1;" : "");
      wrap.appendChild(document.createTextNode(lbl));
      el.style.cssText +=
        ";font-family:Inter,sans-serif;font-size:12.5px;padding:7px 9px;border:1px solid #d5dbe2;" +
        "border-radius:7px;color:#2B323C;background:#fff;";
      wrap.appendChild(el);
      grid.appendChild(wrap);
      fields[key] = el;
    }

    function input(type, placeholder) {
      var el = document.createElement("input");
      el.type = type || "text";
      if (placeholder) el.placeholder = placeholder;
      return el;
    }

    function select(options) {
      var el = document.createElement("select");
      options.forEach(function (o) {
        var opt = document.createElement("option");
        opt.value = o.value;
        opt.textContent = o.label;
        el.appendChild(opt);
      });
      return el;
    }

    addField("drug", "Drug *", input("text", "e.g. Rituxan (rituximab)"));
    addField("dose", "Dose", input("text", "e.g. 1000mg IV q6mo"));
    addField("distribution", "Distribution", select(
      DISTRIBUTIONS.map(function (d) { return { value: d, label: d }; })
    ));
    addField("infusions", "Infusions to date", input("text", "— if not infused"));
    addField("start", "Start (year-month) *", input("month"));
    addField("end", "End (blank = ongoing)", input("month"));
    addField("status", "Outcome", select(
      STATUSES.map(function (s) { return { value: s, label: label(s) }; })
    ), true);
    addField("reason", "Reason / clinical note", input("text", "e.g. Secondary non-response — DAS28 3.1 → 5.0"), true);
    addField("payer", "Payer at time", input("text", "e.g. BCBS FL PPO"), true);

    card.appendChild(grid);

    var btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;justify-content:flex-end;gap:8px;margin-top:18px;";

    var cancel = document.createElement("button");
    cancel.className = "ai-btn ai-btn-ghost";
    cancel.textContent = "Cancel";
    cancel.onclick = function () { modal.style.display = "none"; };

    var save = document.createElement("button");
    save.className = "ai-btn ai-btn-green";
    save.textContent = "💾 Save Episode";
    save.onclick = guard(saveEpisode);

    btnRow.appendChild(cancel);
    btnRow.appendChild(save);
    card.appendChild(btnRow);
    modal.appendChild(card);

    // Click on the dark backdrop closes the form.
    modal.addEventListener("click", function (e) {
      if (e.target === modal) modal.style.display = "none";
    });

    document.body.appendChild(modal);
  }

  function openModal(idx) {
    buildModal();
    editIndex = idx;
    var eps = episodes() || [];
    var t = idx != null ? eps[idx] || {} : {};
    document.getElementById("the-modal-title").textContent =
      idx != null ? "Edit Therapy Episode" : "Add Therapy Episode";

    fields.drug.value = t.drug || "";
    fields.dose.value = t.dose || "";
    fields.distribution.value = DISTRIBUTIONS.indexOf(t.distribution) >= 0 ? t.distribution : "B&B";
    fields.infusions.value = t.infusions != null ? t.infusions : "—";
    fields.start.value = t.start || "";
    fields.end.value = t.end || "";
    fields.status.value = STATUSES.indexOf(t.status) >= 0 ? t.status : "active";
    fields.reason.value = t.reason || "";
    fields.payer.value = t.payer || "";

    modal.style.display = "flex";
    fields.drug.focus();
  }

  function saveEpisode() {
    var eps = episodes();
    if (!eps) { alert("Open a patient first."); return; }

    var drug = (fields.drug.value || "").trim();
    var start = (fields.start.value || "").trim();
    if (!drug) { alert("Drug is required."); return; }
    if (!/^\d{4}-\d{2}$/.test(start)) { alert("Start must be a year and month (e.g. 2025-01)."); return; }
    var end = (fields.end.value || "").trim();
    if (end && !/^\d{4}-\d{2}$/.test(end)) { alert("End must be a year and month, or blank if ongoing."); return; }
    if (end && end < start) { alert("End cannot be before start."); return; }

    var status = fields.status.value;
    if (status === "active" && end) {
      alert('An episode with an end date can’t be "Active" — pick the outcome, or clear the end date.');
      return;
    }

    var t = {
      drug: drug,
      dose: (fields.dose.value || "").trim(),
      distribution: fields.distribution.value,
      start: start,
      end: end || null,
      status: status,
      reason: (fields.reason.value || "").trim() ||
        (status === "active" ? "Active — current therapy" : ""),
      payer: (fields.payer.value || "").trim(),
      infusions: (fields.infusions.value || "").trim() || "—",
    };

    if (editIndex != null) eps[editIndex] = t;
    else eps.push(t);

    // Keep the timeline tidy: oldest first.
    eps.sort(function (a, b) { return (a.start || "").localeCompare(b.start || ""); });

    modal.style.display = "none";
    window.renderTherapyHistory(curId);
    persist(editIndex != null ? "Episode updated and saved to database." : "Episode added and saved to database.");
  }

  function removeEpisode(idx) {
    var eps = episodes();
    if (!eps || !eps[idx]) return;
    if (!confirm('Delete the "' + eps[idx].drug + '" episode? This cannot be undone.')) return;
    eps.splice(idx, 1);
    window.renderTherapyHistory(curId);
    persist("Episode deleted; chart saved to database.");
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
    document.addEventListener("DOMContentLoaded", rewireAddButton);
  } else {
    rewireAddButton();
  }
})();
