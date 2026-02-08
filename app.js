
// Farming CBA Decision Aid  -  Newcastle Business School
// Full upgrade using the real faba beans trial dataset.
// - Automatically loads example_trial_clean_named.tsv on start.
// - Uses all rows and columns; no sampling or removal.
// - Detects key columns, including replicate_id, treatment_name, is_control,
//   yield_t_ha, total_cost_per_ha (variable cost proxy), and
//   cost_amendment_input_per_ha (capital cost proxy).
// - Treats the measured control as the baseline for all comparisons.
// - Presents a control-centric comparison table with plain-language labels.
// - Provides leaderboard, charts, exports (TSV/CSV/XLSX), and AI summary prompt.

(() => {
  "use strict";

  // =========================
  // 0) STATE
  // =========================

  
  // Canonical template headers (matches the example TSV). The template uses these exact column names.
  const CANONICAL_TEMPLATE_HEADERS = [
  "plot_id",
  "treatment_id",
  "replicate_id",
  "amendment_name",
  "practice_change_label",
  "plot_length_m",
  "plot_width_m",
  "plot_area_m2",
  "plants_per_m2",
  "yield_t_ha",
  "grain_moisture_pct",
  "grain_protein_pct",
  "flowering_anthesis_biomass_t_per_ha",
  "hand_cut_harvest_biomass_t_per_ha",
  "practice_change_code",
  "application_rate_text",
  "cost_amendment_input_per_ha_raw",
  "pre_sow_amendment_labour_per_ha_application_could_be_included_in_next_column",
  "pre_sow_amendment_prototype_machinery_for_adding_amendments",
  "pre_sow_amendment_500hp_tractor_speed_tiller_task",
  "seeding_tractor_and_12_m_air-seeder_wet_hire",
  "seeding_sowing_labour_included_in_wet_hire",
  "seeding_amberly_faba_bean",
  "seeding_amberly_faba_bean_2",
  "seeding_dap_fertiliser_treated",
  "seeding_inoculant_f_pea_per_faba",
  "herbicide_cost_per_ha_4farmers_ammonium_sulphate_herbicide_adjuvant",
  "herbicide_cost_per_ha_4farmers_ammonium_sulphate_herbicide_adjuvant_2",
  "herbicide_cost_per_ha_cavalier_oxyfluofen_240",
  "herbicide_cost_per_ha_factor",
  "herbicide_cost_per_ha_roundup_ct",
  "herbicide_cost_per_ha_roundup_ultra_max",
  "herbicide_cost_per_ha_supercharge_elite_discontinued",
  "herbicide_cost_per_ha_platnium_clethodim_360",
  "herbicide_cost_per_ha_mentor",
  "herbicide_cost_per_ha_simazine_900",
  "fungicide_cost_per_ha_veritas_opti",
  "fungicide_cost_per_ha_flutriafol_fungicide",
  "fungicide_cost_per_ha_barrack_fungicide_discontinued",
  "fungicide_cost_per_ha_barrack_fungicide_discontinued_2",
  "insecticide_cost_per_ha_talstar",
  "insecticide_cost_per_ha_talstar_2",
  "labour_22_pre_sowing_labour",
  "labour_22_amendment_labour",
  "labour_22_sowing_labour",
  "labour_22_herbicide_labour",
  "labour_22_herbicide_labour_2",
  "labour_22_herbicide_labour_3",
  "labour_22_harvesting_labour",
  "labour_22_harvesting_labour_2",
  "capital_22_pre_sowing_amendment_5_tyne_ripper",
  "capital_22_speed_tiller_10_m",
  "capital_22_air_seeder_12_m",
  "capital_22_36_m_boomspray",
  "capital_22_smaller_tractor_150_hp",
  "capital_22_large_tractor_500hp",
  "capital_22_header_12_m_front",
  "capital_22_ute",
  "capital_22_truck",
  "transport_22_utes_per_kilometer",
  "transport_22_trucks_per_kilometer",
  "should_a_new_price_be_sought_for_here_tractor",
  "transport_22_speed_tiller",
  "transport_22_air_seeder",
  "machinery_22_boom_spray",
  "machinery_22_header",
  "machinery_22_truck",
  "total_cost_per_ha_raw",
  "is_control",
  "treatment_name",
  "cost_amendment_input_per_ha",
  "total_cost_per_ha",
  "control_yield_t_ha",
  "control_total_cost_per_ha",
  "delta_yield_t_ha",
  "delta_cost_per_ha"
];

  // Short, practical descriptions for the template guide.
  const TEMPLATE_COLUMN_GUIDE = {
  "plot_id": "Optional. A plot identifier if you have one.",
  "replicate_id": "Replicate number or label (for example 1, 2, 3).",
  "amendment_name": "Treatment name. Keep this identical across replicates.",
  "practice_change_code": "Control marker. Write 'control' for control rows. Leave blank or write 'treatment' for treatments.",
  "yield_t_ha": "Required. Yield in tonnes per hectare.",
  "cost_amendment_input_per_ha_raw": "Optional. Input cost per hectare for the treatment, if available."
};

const state = {
    version: "1.7.0",
    uploadMeta: { fileName: null, uploadedAt: null },
    rawText: "",
    pendingFile: null,
    pendingText: null,
    pendingPreview: null,
    pendingHeaderMapping: null,
    headerMappingAccepted: false,
    pendingCleanedText: null,
    headers: [],
    rows: [],
    columnMap: null,
    inferredCostColumns: [],
    treatments: [], // aggregated per treatment
    controlName: null,
    params: {
      pricePerTonne: 500,
      years: 10,
      persistenceYears: 10,
      discountRate: 5
    },
    results: {
      treatments: [],
      control: null
    },
    flags: {
      indicative: false,
      indicativeReasons: []
    },
    ai: {
      farmerPrompt: "",
      reportPrompt: "",
      askAnswer: "",
      voiceText: "",
      voiceRows: [],
      coachSuggestion: null
    },
    privacy: {
      promptOnly: true,
      apiMode: false,
      apiKey: "",
      apiEndpoint: "https://api.openai.com/v1/responses"
    },
    charts: {
      netProfitDelta: null,
      costsBenefits: null
    }
  };

  // =========================
  // 1) UTILITIES
  // =========================

  function showToast(message, type = "info", timeoutMs = 3200) {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <div>${message}</div>
      <button class="toast-dismiss" aria-label="Dismiss">&times;</button>
    `;
    container.appendChild(toast);

    const remove = () => {
      if (!toast.parentElement) return;
      toast.style.opacity = "0";
      toast.style.transform = "translateY(4px)";
      setTimeout(() => {
        if (toast.parentElement) {
          toast.parentElement.removeChild(toast);
        }
      }, 150);
    };

    toast.querySelector(".toast-dismiss").addEventListener("click", remove);
    setTimeout(remove, timeoutMs);
  }

  function escapeHtml(value) {
    const s = value === null || value === undefined ? "" : String(value);
    return s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }


function levenshtein(a, b) {
  const s = String(a || "");
  const t = String(b || "");
  const n = s.length;
  const m = t.length;
  if (n === 0) return m;
  if (m === 0) return n;
  const dp = new Array(m + 1);
  for (let j = 0; j <= m; j++) dp[j] = j;
  for (let i = 1; i <= n; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= m; j++) {
      const tmp = dp[j];
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[m];
}

function median(values) {
  const nums = (values || [])
    .map((v) => parseNumber(v))
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  if (!nums.length) return NaN;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function looksLikeMoneyString(v) {
  const s = String(v || "").trim();
  return s.includes("$") || s.toLowerCase().includes("aud");
}

function stripNumericFormatting(v) {
  if (v === null || v === undefined) return "";
  const s = String(v).trim();
  if (!s) return "";
  // Remove common formatting: commas, currency symbols, spaces
  return s.replace(/\$/g, "").replace(/,/g, "").replace(/\s+/g, " ");
}

  function parseNumber(value) {
    if (value === null || value === undefined) return NaN;
    if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
    const trimmed = String(value).trim();
    if (!trimmed) return NaN;
    const cleaned = trimmed.replace(/,/g, "");
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : NaN;
  }

  function parseBoolean(value) {
    if (value === null || value === undefined) return false;
    const s = String(value).trim().toLowerCase();
    return s === "true" || s === "1" || s === "yes" || s === "y" || s === "control";
  }

  function discountFactorSum(discountRatePct, years) {
    const r = discountRatePct / 100;
    if (years <= 0) return 0;
    if (r === 0) return years;
    let sum = 0;
    for (let t = 1; t <= years; t++) {
      sum += 1 / Math.pow(1 + r, t);
    }
    return sum;
  }

  function meanIgnoringNaN(values) {
    if (!values || values.length === 0) return NaN;
    let sum = 0;
    let n = 0;
    for (const v of values) {
      const x = parseNumber(v);
      if (!Number.isNaN(x)) {
        sum += x;
        n++;
      }
    }
    return n === 0 ? NaN : sum / n;
  }

  function formatCurrency(value) {
    if (value === null || value === undefined || Number.isNaN(value)) return "–";
    try {
      return new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency: "AUD",
        maximumFractionDigits: Math.abs(value) < 1000 ? 2 : 0
      }).format(value);
    } catch (_) {
      return value.toFixed(0);
    }
  }

  function formatNumber(value, decimals = 2) {
    if (value === null || value === undefined || Number.isNaN(value)) return "–";
    return value.toFixed(decimals);
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // =========================
  // 2) DATA PARSING
  // =========================

  function detectDelimiter(headerLine) {
    if (!headerLine) return "\t";
    const tabCount = (headerLine.match(/\t/g) || []).length;
    const commaCount = (headerLine.match(/,/g) || []).length;
    return tabCount >= commaCount ? "\t" : ",";
  }

  function parseDelimitedText(text) {
    const trimmed = text.replace(/\r\n/g, "\n").trim();
    if (!trimmed) {
      throw new Error("No data found in the provided text.");
    }

    const lines = trimmed.split("\n").filter((l) => l.trim().length > 0);
    const delimiter = detectDelimiter(lines[0]);
    const headers = lines[0].split(delimiter).map((h) => h.trim());
    const rows = [];

    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(delimiter);
      const row = {};
      for (let j = 0; j < headers.length; j++) {
        row[headers[j]] = j < parts.length ? parts[j] : "";
      }
      rows.push(row);
    }
    return { headers, rows };
  }

  // Map required semantic columns to actual dataset headers
  function detectColumnMap(headers) {
    const lcHeaders = headers.map((h) => h.toLowerCase());

    const findCol = (aliases) => {
      for (const alias of aliases) {
        const idx = lcHeaders.indexOf(alias.toLowerCase());
        if (idx !== -1) return headers[idx];
      }
      return null;
    };

    const map = {
      plotId: findCol(["plot_id"]),
      replicate: findCol(["replicate_id", "replicate", "rep", "rep_no"]),
      treatmentName: findCol(["treatment_name", "amendment_name", "treatment"]),
      isControl: findCol(["is_control", "control_flag", "control", "practice_change_code", "practice_change_label"]),
      yield: findCol(["yield_t_ha", "yield", "yield_t/ha"]),
      variableCost: findCol([
        "total_cost_per_ha",
        "variable_cost_per_ha",
        "total_cost_per_ha_raw",
        "cost_amendment_input_per_ha_raw"
      ]),
      capitalCost: findCol([
        "capital_cost_per_ha",
        "cost_amendment_input_per_ha"
      ])
    };

    return map;
  }

  // Infer cost columns from the dataset when a single total cost column is not provided.
  // This keeps the tool usable with trial datasets that store costs as multiple item columns.
  function inferCostColumns(headers, rows) {
    const lower = headers.map((h) => h.toLowerCase());
    const exclude = (h) => {
      return (
        h.includes("yield") ||
        h.includes("moisture") ||
        h.includes("protein") ||
        h.includes("biomass") ||
        h.includes("plants") ||
        h.includes("plot_") ||
        h.includes("plot ") ||
        h.includes("width") ||
        h.includes("length") ||
        h.includes("area") ||
        h.includes("_m2") ||
        h.includes("pct") ||
        h.includes("percentage") ||
        h.includes("rate") ||
        h.includes("id") ||
        h.includes("label") ||
        h.includes("name") ||
        h.includes("code")
      );
    };

    const sample = rows.slice(0, Math.min(60, rows.length));
    const scores = new Map(); // header -> numeric count
    for (const h of headers) scores.set(h, 0);

    for (const row of sample) {
      for (const h of headers) {
        const v = parseNumber(row[h]);
        if (!Number.isNaN(v)) scores.set(h, scores.get(h) + 1);
      }
    }

    const inferred = [];
    for (const h of headers) {
      const hL = h.toLowerCase();
      const numericCount = scores.get(h) || 0;
      const numericShare = sample.length ? numericCount / sample.length : 0;
      const looksCosty =
        hL.includes("cost") ||
        hL.includes("hire") ||
        hL.includes("labour") ||
        hL.includes("labor") ||
        hL.includes("tractor") ||
        hL.includes("seeding") ||
        hL.includes("sowing") ||
        hL.includes("herbicide") ||
        hL.includes("fert") ||
        hL.includes("amendment") ||
        hL.includes("inoculant");

      if (!exclude(hL) && (numericShare >= 0.3 || looksCosty) && numericCount > 0) {
        inferred.push(h);
      }
    }
    return inferred;
  }

  function sumRowCosts(row, costColumns) {
    let total = 0;
    let any = false;
    for (const h of costColumns) {
      const v = parseNumber(row[h]);
      if (!Number.isNaN(v)) {
        total += v;
        any = true;
      }
    }
    return any ? total : NaN;
  }


  // =========================
  // 3) AGGREGATION & CBA
  // =========================

  function aggregateTreatments() {
    const { headers, rows } = state;
    if (!headers.length || !rows.length) return;

    const columnMap = detectColumnMap(headers);
    state.columnMap = columnMap;

    // If no single total cost column is provided, infer likely cost item columns and sum them.
    if (!columnMap.variableCost) {
      state.inferredCostColumns = inferCostColumns(headers, rows);
    } else {
      state.inferredCostColumns = [];
    }

    const summaryByName = new Map();
    let controlNameFromFlag = null;

    for (const row of rows) {
      const tNameRaw = columnMap.treatmentName
        ? row[columnMap.treatmentName]
        : "";
      const treatmentName = tNameRaw ? String(tNameRaw).trim() : "";
      if (!treatmentName) continue;

      if (!summaryByName.has(treatmentName)) {
        summaryByName.set(treatmentName, {
          name: treatmentName,
          replicates: [],
          yields: [],
          variableCosts: [],
          capitalCosts: [],
          isControlFlagged: false
        });
      }
      const t = summaryByName.get(treatmentName);

      const repVal = columnMap.replicate ? row[columnMap.replicate] : null;
      if (repVal !== null && repVal !== undefined && String(repVal).trim()) {
        t.replicates.push(repVal);
      }

      if (columnMap.yield) {
        const y = parseNumber(row[columnMap.yield]);
        if (!Number.isNaN(y)) t.yields.push(y);
      }
      {
        let vc = NaN;
        if (columnMap.variableCost) {
          vc = parseNumber(row[columnMap.variableCost]);
        } else if (state.inferredCostColumns && state.inferredCostColumns.length) {
          vc = sumRowCosts(row, state.inferredCostColumns);
        }
        if (!Number.isNaN(vc)) t.variableCosts.push(vc);
      }
      if (columnMap.capitalCost) {
        const cc = parseNumber(row[columnMap.capitalCost]);
        if (!Number.isNaN(cc)) t.capitalCosts.push(cc);
      }
      if (columnMap.isControl) {
        const isCtrl = parseBoolean(row[columnMap.isControl]);
        if (isCtrl) {
          t.isControlFlagged = true;
          controlNameFromFlag = treatmentName;
        }
      }
    }

    // Decide control treatment
    let controlName = controlNameFromFlag;
    if (!controlName) {
      for (const [name, t] of summaryByName.entries()) {
        if (name.toLowerCase().includes("control")) {
          controlName = name;
          break;
        }
      }
    }
    if (!controlName && summaryByName.size > 0) {
      controlName = summaryByName.keys().next().value;
    }
    state.controlName = controlName || null;

    const treatments = [];
    for (const [name, t] of summaryByName.entries()) {
      const avgYield = meanIgnoringNaN(t.yields);
      const avgVarCost = meanIgnoringNaN(t.variableCosts);
      const avgCapCost = Number.isNaN(meanIgnoringNaN(t.capitalCosts))
        ? 0
        : meanIgnoringNaN(t.capitalCosts);
      treatments.push({
        name,
        isControl: name === controlName,
        avgYield,
        avgVarCost,
        avgCapCost
      });
    }

    state.treatments = treatments;
  }

  function computeCBA() {
    const { treatments, controlName, params } = state;
    if (!treatments.length || !controlName) return;

    const control = treatments.find((t) => t.name === controlName) || treatments[0];

    const price = parseNumber(params.pricePerTonne) || 0;
    const years = Math.max(1, parseInt(params.years, 10) || 1);
    const persistenceYears = Math.max(
      1,
      Math.min(years, parseInt(params.persistenceYears, 10) || years)
    );
    const discountRate = parseNumber(params.discountRate);
    const factorBenefits = discountFactorSum(discountRate, persistenceYears);
    const factorCosts = discountFactorSum(discountRate, years);

    const results = [];
    let isIndicative = false;
    for (const t of treatments) {
      const avgYield = parseNumber(t.avgYield);
      const avgVarCost = parseNumber(t.avgVarCost);
      const avgCapCost = parseNumber(t.avgCapCost);

      const pvBenefits = Number.isNaN(avgYield)
        ? NaN
        : avgYield * price * factorBenefits;
      const pvVarCosts = Number.isNaN(avgVarCost)
        ? NaN
        : avgVarCost * factorCosts;
      const pvCapCosts = Number.isNaN(avgCapCost) ? 0 : avgCapCost;
      const pvTotalCosts =
        Number.isNaN(pvVarCosts) && Number.isNaN(pvCapCosts)
          ? NaN
          : (Number.isNaN(pvVarCosts) ? 0 : pvVarCosts) + pvCapCosts;
      const npv =
        Number.isNaN(pvBenefits) || Number.isNaN(pvTotalCosts)
          ? NaN
          : pvBenefits - pvTotalCosts;
      const bcr =
        !Number.isNaN(pvBenefits) && pvTotalCosts > 0
          ? pvBenefits / pvTotalCosts
          : NaN;
      const roi =
        !Number.isNaN(npv) && pvTotalCosts > 0
          ? (npv / pvTotalCosts) * 100
          : NaN;

      results.push({
        name: t.name,
        isControl: t.name === controlName,
        avgYield,
        avgVarCost,
        avgCapCost,
        pvBenefits,
        pvTotalCosts,
        npv,
        bcr,
        roi
      });
    }

    // Control metrics
    const controlRes = results.find((r) => r.isControl) || results[0];

    // If key cost fields are missing, fall back to indicative results based on yields and benefits.
    const hasAnyCost = results.some((r) => !Number.isNaN(r.pvTotalCosts));
    if (!hasAnyCost) {
      isIndicative = true;
    }

    const cPvBenefits = controlRes.pvBenefits;
    const cPvCosts = controlRes.pvTotalCosts;
    const cNpv = controlRes.npv;
    const cAvgYield = controlRes.avgYield;

    // Differences vs control and ranking
    for (const r of results) {
      r.deltaPvBenefits = r.pvBenefits - cPvBenefits;
      r.deltaYield = r.avgYield - cAvgYield;
      r.deltaPvCosts = r.pvTotalCosts - cPvCosts;
      r.deltaNpv = r.npv - cNpv;
    }

    results.sort((a, b) => {
      const aPrimary = Number.isNaN(a.npv) ? -Infinity : a.npv;
      const bPrimary = Number.isNaN(b.npv) ? -Infinity : b.npv;
      if (aPrimary !== -Infinity || bPrimary !== -Infinity) return bPrimary - aPrimary;
      const aFallback = Number.isNaN(a.avgYield) ? -Infinity : a.avgYield;
      const bFallback = Number.isNaN(b.avgYield) ? -Infinity : b.avgYield;
      return bFallback - aFallback;
    });

    results.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    state.results = {
      isIndicative,

      treatments: results,
      control: controlRes,
      price,
      years,
      persistenceYears,
      discountRate
    };
  }

  // =========================
  // 4) RENDERING
  // =========================

  function renderOverview() {
    const container = document.getElementById("overviewSummary");
    if (!container) return;
    container.innerHTML = "";

    if (!state.rows.length || !state.treatments.length) {
      container.innerHTML = `<p class="small muted">No dataset loaded yet.</p>`;
      return;
    }

    const nPlots = state.rows.length;
    const nTreatments = state.treatments.length;
    const nReplicates = new Set(
      state.rows
        .map((r) =>
          state.columnMap && state.columnMap.replicate
            ? r[state.columnMap.replicate]
            : null
        )
        .filter((x) => x !== null && x !== undefined && String(x).trim() !== "")
    ).size;

    const controlName = state.controlName || "Not identified";

    const cards = [
      {
        label: "Plots in dataset",
        value: nPlots
      },
      {
        label: "Distinct treatments",
        value: nTreatments
      },
      {
        label: "Replicates",
        value: nReplicates || "–"
      },
      {
        label: "Control treatment",
        value: controlName
      }
    ];

    for (const c of cards) {
      const div = document.createElement("div");
      div.className = "summary-card";
      div.innerHTML = `
        <div class="summary-card-label">${c.label}</div>
        <div class="summary-card-value">${c.value}</div>
      `;
      container.appendChild(div);
    }
  }

  function renderDataSummaryAndChecks() {
    const summaryEl = document.getElementById("dataSummary");
    const checksEl = document.getElementById("dataChecks");
    if (!summaryEl || !checksEl) return;

    if (!state.rows.length || !state.headers.length) {
      summaryEl.textContent = "No dataset loaded.";
      checksEl.innerHTML = "";
      return;
    }

    const nRows = state.rows.length;
    const nCols = state.headers.length;
    summaryEl.textContent = `${nRows} plot rows, ${nCols} columns. All rows and columns are used in calculations.`;

    const cm = state.columnMap;
    const checks = [];

    const addCheck = (ok, label, detail, severity) => {
      checks.push({ ok, label, detail, severity });
    };

    const addColCheck = (purpose, colName) => {
      if (colName) {
        addCheck(
          true,
          `${purpose} column found`,
          `"${colName}" is used for ${purpose.toLowerCase()}.`,
          "ok"
        );
      } else {
        addCheck(
          false,
          `${purpose} column missing`,
          `No column was found for ${purpose.toLowerCase()}. The tool will still run but some metrics may be incomplete.`,
          "warn"
        );
      }
    };

    addColCheck("Treatment name", cm.treatmentName);
    addColCheck("Control flag", cm.isControl);
    addColCheck("Replicate", cm.replicate);
    addColCheck("Yield", cm.yield);
    addColCheck("Variable cost", cm.variableCost);
    addColCheck("Capital cost", cm.capitalCost);

    const missingYieldRows = state.rows.filter((r) => {
      if (!cm.yield) return false;
      const v = r[cm.yield];
      return v === null || v === undefined || String(v).trim() === "";
    }).length;

    if (missingYieldRows > 0) {
      addCheck(
        false,
        "Missing yield values",
        `${missingYieldRows} rows have missing yield; these rows still count for costs but are excluded from yield averages.`,
        "warn"
      );
    } else {
      addCheck(
        true,
        "Yield values present",
        "All rows have yield values in the detected yield column.",
        "ok"
      );
    }

    checksEl.innerHTML = "";
    for (const c of checks) {
      const li = document.createElement("li");
      li.className = "check-item";
      const pillClass =
        c.severity === "err" ? "err" : c.severity === "warn" ? "warn" : "ok";
      li.innerHTML = `
        <span class="check-pill ${pillClass}">${c.ok ? "OK" : "Check"}</span>
        <span>${c.label}. ${c.detail}</span>
      `;
      checksEl.appendChild(li);
    }
  }

  function renderControlChoice() {
    const select = document.getElementById("controlChoice");
    if (!select) return;
    select.innerHTML = "";

    if (!state.treatments.length) return;

    for (const t of state.treatments) {
      const opt = document.createElement("option");
      opt.value = t.name;
      opt.textContent = t.name;
      if (t.name === state.controlName) {
        opt.selected = true;
      }
      select.appendChild(opt);
    }
  }

  function renderLeaderboard() {
    const container = document.getElementById("leaderboardContainer");
    const filterSelect = document.getElementById("leaderboardFilter");
    if (!container) return;

    container.innerHTML = "";

    const { treatments } = state.results;
    if (!treatments || !treatments.length) {
      container.innerHTML =
        '<p class="small muted">No results yet. Load data and apply scenario settings.</p>';
      return;
    }

    const filter = filterSelect ? filterSelect.value : "all";

    let rows = treatments.slice();
    const control = treatments.find((t) => t.isControl);

    if (filter === "topNPV") {
      rows = rows
        .slice()
        .filter((r) => !Number.isNaN(r.npv))
        .sort((a, b) => b.npv - a.npv)
        .slice(0, 5);
    } else if (filter === "topBCR") {
      rows = rows
        .slice()
        .filter((r) => !Number.isNaN(r.bcr))
        .sort((a, b) => b.bcr - a.bcr)
        .slice(0, 5);
    } else if (filter === "betterThanControl" && control) {
      rows = rows.filter((r) => r.npv > control.npv);
    }

    const table = document.createElement("table");
    table.className = "leaderboard-table";
    const thead = document.createElement("thead");
    thead.innerHTML = `
      <tr>
        <th>Rank</th>
        <th>Treatment</th>
        <th>Net profit over time</th>
        <th>Difference in net profit vs control</th>
      </tr>
    `;
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const r of rows) {
      const tr = document.createElement("tr");
      if (r.isControl) {
        tr.classList.add("highlight-better");
      } else if (r.deltaNpv < 0) {
        tr.classList.add("highlight-worse");
      }

      const deltaText = r.isControl
        ? "Baseline"
        : `${r.deltaNpv >= 0 ? "+" : ""}${formatCurrency(r.deltaNpv)}`;

      tr.innerHTML = `
        <td>${r.rank}</td>
        <td>
          ${r.name}
          ${r.isControl ? '<span class="tag-control">Control</span>' : ""}
        </td>
        <td>${formatCurrency(r.npv)}</td>
        <td>${deltaText}</td>
      `;
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    container.appendChild(table);
  }

  function renderComparisonTable() {
    const table = document.getElementById("comparisonTable");
    if (!table) return;

    table.innerHTML = "";

    const { treatments } = state.results;
    if (!treatments || !treatments.length) {
      table.innerHTML =
        '<tbody><tr><td class="small muted">No results yet. Load data and apply scenario settings.</td></tr></tbody>';
      return;
    }

    const control = treatments.find((t) => t.isControl) || treatments[0];
    const nonControl = treatments.filter((t) => !t.isControl);
    const ordered = [control, ...nonControl];

    const indicators = [
      { key: "pvBenefits", label: "Total benefits over time (discounted)" },
      { key: "pvTotalCosts", label: "Total costs over time (discounted)" },
      { key: "npv", label: "Net profit over time" },
      { key: "bcr", label: "Benefit per dollar spent" },
      { key: "roi", label: "Return on investment (percent)" },
      { key: "rank", label: "Overall ranking" },
      {
        key: "deltaNpv",
        label: "Difference in net profit compared with control"
      },
      {
        key: "deltaPvCosts",
        label: "Difference in total cost compared with control"
      }
    ];

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    headRow.innerHTML =
      '<th class="sticky-col">What is measured</th>' +
      ordered
        .map(
          (t) =>
            `<th>${t.isControl ? "Control (baseline)" : escapeHtml(t.name)}</th>`
        )
        .join("");
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    for (const ind of indicators) {
      const tr = document.createElement("tr");
      const firstCell = document.createElement("td");
      firstCell.className = "sticky-col";
      firstCell.innerHTML = `<span class="indicator-name">${ind.label}</span>`;
      tr.appendChild(firstCell);

      for (const t of ordered) {
        const r = treatments.find((x) => x.name === t.name);
        const td = document.createElement("td");
        let mainVal = "";
        let subVal = "";
        let subClass = "";

        if (ind.key === "pvBenefits") {
          mainVal = formatCurrency(r.pvBenefits);
          if (!r.isControl) {
            const delta = r.deltaPvBenefits;
            if (!Number.isNaN(delta)) {
              subVal = `${delta >= 0 ? "+" : ""}${formatCurrency(delta)} vs control`;
              subClass = delta >= 0 ? "cell-better" : "cell-worse";
            }
          }
        } else if (ind.key === "pvTotalCosts") {
          mainVal = formatCurrency(r.pvTotalCosts);
          if (!r.isControl) {
            const delta = r.deltaPvCosts;
            if (!Number.isNaN(delta)) {
              subVal = `${delta >= 0 ? "+" : ""}${formatCurrency(
                delta
              )} vs control`;
              subClass = delta <= 0 ? "cell-better" : "cell-worse";
            }
          }
        } else if (ind.key === "npv") {
          mainVal = formatCurrency(r.npv);
          if (!r.isControl) {
            const delta = r.deltaNpv;
            if (!Number.isNaN(delta)) {
              subVal = `${delta >= 0 ? "+" : ""}${formatCurrency(
                delta
              )} vs control`;
              subClass = delta >= 0 ? "cell-better" : "cell-worse";
            }
          } else {
            subVal = "Baseline level";
          }
        } else if (ind.key === "bcr") {
          mainVal = Number.isNaN(r.bcr) ? "–" : formatNumber(r.bcr, 2);
        } else if (ind.key === "roi") {
          mainVal = Number.isNaN(r.roi)
            ? "–"
            : `${formatNumber(r.roi, 1)}%`;
        } else if (ind.key === "rank") {
          mainVal = r.rank;
        } else if (ind.key === "deltaNpv") {
          mainVal = r.isControl
            ? "0 (baseline)"
            : `${r.deltaNpv >= 0 ? "+" : ""}${formatCurrency(r.deltaNpv)}`;
          if (!r.isControl) {
            subClass = r.deltaNpv >= 0 ? "cell-better" : "cell-worse";
          }
        } else if (ind.key === "deltaPvCosts") {
          mainVal = r.isControl
            ? "0 (baseline)"
            : `${r.deltaPvCosts >= 0 ? "+" : ""}${formatCurrency(
                r.deltaPvCosts
              )}`;
          if (!r.isControl) {
            subClass = r.deltaPvCosts <= 0 ? "cell-better" : "cell-worse";
          }
        }

        td.innerHTML = `
          <div class="cell-main">${mainVal}</div>
          <div class="cell-sub ${subClass}">${subVal}</div>
        `;
        tr.appendChild(td);
      }

      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
  }

  function renderCharts() {
    const { treatments } = state.results;
    if (!treatments || !treatments.length) return;

    const control = treatments.find((t) => t.isControl);
    const nonControl = treatments.filter((t) => !t.isControl);
    const all = treatments.slice();

    // Net profit vs control chart
    const ctxNet = document.getElementById("chartNetProfitVsControl");
    if (ctxNet) {
      if (state.charts.netProfitDelta) {
        state.charts.netProfitDelta.destroy();
      }
      const labels = nonControl.map((t) => t.name);
      const dataDelta = nonControl.map((t) => t.deltaNpv);

      state.charts.netProfitDelta = new Chart(ctxNet, {
        type: "bar",
        data: {
          labels,
          datasets: [
            {
              label: "Difference in net profit vs control (per hectare)",
              data: dataDelta
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: {
              ticks: { font: { size: 10 } }
            },
            y: {
              title: {
                display: true,
                text: "Difference in net profit (AUD per hectare)"
              }
            }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) =>
                  `${ctx.dataset.label}: ${formatCurrency(ctx.parsed.y)}`
              }
            }
          }
        }
      });
    }

    // Costs and benefits chart
    const ctxCB = document.getElementById("chartCostsBenefits");
    if (ctxCB) {
      if (state.charts.costsBenefits) {
        state.charts.costsBenefits.destroy();
      }

      const labelsCB = all.map((t) =>
        t.isControl ? `${t.name} (control)` : t.name
      );
      const benefits = all.map((t) => t.pvBenefits);
      const costs = all.map((t) => t.pvTotalCosts);

      state.charts.costsBenefits = new Chart(ctxCB, {
        type: "bar",
        data: {
          labels: labelsCB,
          datasets: [
            {
              label: "Total benefits over time (discounted)",
              data: benefits
            },
            {
              label: "Total costs over time (discounted)",
              data: costs
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: {
              stacked: false,
              ticks: { font: { size: 10 } }
            },
            y: {
              stacked: false,
              title: {
                display: true,
                text: "AUD per hectare"
              }
            }
          },
          plugins: {
            tooltip: {
              callbacks: {
                label: (ctx) =>
                  `${ctx.dataset.label}: ${formatCurrency(ctx.parsed.y)}`
              }
            }
          }
        }
      });
    }
  }

  
  function copyAiBriefingToClipboard(silent = false) {
    const textarea = document.getElementById("aiBriefing");
    if (!textarea) return;
    const text = textarea.value || "";
    if (!text.trim()) {
      if (!silent) showToast("No summary prompt available yet.", "error");
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => { if (!silent) showToast("Summary prompt copied.", "success"); },
        () => fallbackCopy(textarea, silent)
      );
    } else {
      fallbackCopy(textarea, silent);
    }
  }

  function fallbackCopy(textarea, silent) {
    textarea.focus();
    textarea.select();
    try {
      document.execCommand("copy");
      if (!silent) showToast("Summary prompt copied.", "success");
    } catch (err) {
      if (!silent) showToast("Copy failed. You can select and copy the text manually.", "error");
    }
  }

function buildAiBriefingPrompt() {
    const textarea = document.getElementById("aiBriefing");
    if (!textarea) return;

    const { treatments, control, price, years, persistenceYears, discountRate } =
      state.results;
    if (!treatments || !treatments.length || !control) {
      textarea.value =
        "No scenario is available yet. Load the trial dataset, apply scenario settings, and then regenerate this summary.";
      return;
    }

    const lines = [];
    lines.push(
      "You are reviewing a cost–benefit analysis based on a real faba beans soil amendment trial."
    );
    lines.push(
      "All figures are calculated from the full trial dataset without dropping any plots."
    );
    lines.push("");
    lines.push("Scenario settings:");
    lines.push(
      `- Grain price per tonne: ${formatCurrency(price)} per tonne of harvested grain.`
    );
    lines.push(
      `- Years of benefits and costs: ${years} years are included in the analysis.`
    );
    lines.push(
      `- Years that yield gains last: yield gains from treatments are assumed to last for ${persistenceYears} years.`
    );
    lines.push(
      `- Discount rate: ${discountRate.toFixed(
        1
      )} percent per year is used to express future flows in today’s dollars.`
    );
    lines.push("");
    lines.push(
      `The control treatment is "${control.name}". It is the baseline for all comparisons.`
    );
    lines.push(
      `Its discounted total benefits per hectare are ${formatCurrency(
        control.pvBenefits
      )}, its discounted total costs are ${formatCurrency(
        control.pvTotalCosts
      )}, and its net profit over time is ${formatCurrency(control.npv)}.`
    );
    lines.push("");
    lines.push(
      "For each other treatment, describe how it compares with the control in terms of total discounted benefits, total discounted costs, and net profit per hectare. Focus on practical interpretation for farmers and advisers."
    );
    lines.push("");
    lines.push("Key treatment results to interpret:");
    for (const t of treatments) {
      const label = t.isControl ? "Control" : "Treatment";
      const deltaNpvText = t.isControl
        ? "0 (baseline)"
        : `${t.deltaNpv >= 0 ? "higher" : "lower"} net profit of about ${formatCurrency(
            Math.abs(t.deltaNpv)
          )} per hectare compared with the control.`;
      const deltaCostText = t.isControl
        ? "0 (baseline)"
        : `${t.deltaPvCosts >= 0 ? "higher" : "lower"} discounted total costs by about ${formatCurrency(
            Math.abs(t.deltaPvCosts)
          )} per hectare relative to the control.`;

      lines.push(
        `- ${label} "${t.name}": net profit over time ${formatCurrency(
          t.npv
        )} per hectare; benefit per dollar spent around ${
          Number.isNaN(t.bcr) ? "not defined" : t.bcr.toFixed(2)
        }; return on investment about ${
          Number.isNaN(t.roi) ? "not defined" : t.roi.toFixed(1)
        } percent. This corresponds to ${deltaNpvText} It also has ${deltaCostText}`
      );
    }
    lines.push("");
    lines.push(
      "Write a concise narrative that explains which treatments look most promising, where gains come from higher yields versus lower costs, and how much better or worse they are than the control in practical terms."
    );
    lines.push(
      "Use clear language that farmers, agronomists, and policy makers can understand. Avoid technical shorthand such as NPV or BCR; instead, talk about total profit over time, total costs over time, and benefit per dollar spent."
    );

    textarea.value = lines.join("\n");
  }

  // =========================
  // 5) EXPORTS
  // =========================

  function exportCleanDatasetTSV() {
    if (!state.headers.length || !state.rows.length) {
      showToast("No dataset to export.", "error");
      return;
    }
    const headerLine = state.headers.join("\t");
    const lines = [headerLine];

    for (const row of state.rows) {
      const cells = state.headers.map((h) => {
        const v = row[h];
        return v === undefined || v === null ? "" : String(v);
      });
      lines.push(cells.join("\t"));
    }

    const blob = new Blob([lines.join("\n")], {
      type: "text/tab-separated-values;charset=utf-8;"
    });
    downloadBlob(blob, safeFilename("cleaned_dataset","tsv"));
    showToast("Cleaned dataset (TSV) downloaded.", "success");
  }

  function exportTreatmentSummaryCSV() {
    const ready = ensureResultsReady("exporting the treatment summary");
    if (!ready) return;

    const { treatments } = state.results;
    if (!treatments || !treatments.length) {
      showToast("No treatment summary to export.", "error");
      return;
    }

    const headers = [
      "Treatment name",
      "Is control",
      "Average yield (t per ha)",
      "Average variable cost (per ha)",
      "Average capital cost (per ha)",
      "Total benefits over time (discounted)",
      "Total costs over time (discounted)",
      "Net profit over time",
      "Benefit per dollar spent",
      "Return on investment (percent)",
      "Rank",
      "Difference in net profit vs control",
      "Difference in total cost vs control"
    ];

    const lines = [];
    lines.push(headers.join(","));

    for (const t of treatments) {
      const row = [
        `"${t.name.replace(/"/g, '""')}"`,
        t.isControl ? "TRUE" : "FALSE",
        Number.isNaN(t.avgYield) ? "" : t.avgYield.toFixed(4),
        Number.isNaN(t.avgVarCost) ? "" : t.avgVarCost.toFixed(4),
        Number.isNaN(t.avgCapCost) ? "" : t.avgCapCost.toFixed(4),
        Number.isNaN(t.pvBenefits) ? "" : t.pvBenefits.toFixed(2),
        Number.isNaN(t.pvTotalCosts) ? "" : t.pvTotalCosts.toFixed(2),
        Number.isNaN(t.npv) ? "" : t.npv.toFixed(2),
        Number.isNaN(t.bcr) ? "" : t.bcr.toFixed(4),
        Number.isNaN(t.roi) ? "" : t.roi.toFixed(2),
        t.rank,
        Number.isNaN(t.deltaNpv) ? "" : t.deltaNpv.toFixed(2),
        Number.isNaN(t.deltaPvCosts) ? "" : t.deltaPvCosts.toFixed(2)
      ];
      lines.push(row.join(","));
    }

    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;"
    });
    downloadBlob(blob, safeFilename("treatment_summary","csv"));
    showToast("Treatment summary (CSV) downloaded.", "success");
  }

  function exportComparisonCSV() {
    const ready = ensureResultsReady("exporting the comparison table");
    if (!ready) return;

    const { treatments } = state.results;
    if (!treatments || !treatments.length) {
      showToast("No results table to export.", "error");
      return;
    }

    const indicators = [
      { key: "pvBenefits", label: "Total benefits over time (discounted)" },
      { key: "pvTotalCosts", label: "Total costs over time (discounted)" },
      { key: "npv", label: "Net profit over time" },
      { key: "bcr", label: "Benefit per dollar spent" },
      { key: "roi", label: "Return on investment (percent)" },
      { key: "rank", label: "Overall ranking" },
      {
        key: "deltaNpv",
        label: "Difference in net profit compared with control"
      },
      {
        key: "deltaPvCosts",
        label: "Difference in total cost compared with control"
      }
    ];

    const control = treatments.find((t) => t.isControl) || treatments[0];
    const nonControl = treatments.filter((t) => !t.isControl);
    const ordered = [control, ...nonControl];

    const header = ["What is measured"];
    for (const t of ordered) {
      header.push(t.isControl ? "Control (baseline)" : t.name);
    }

    const lines = [];
    lines.push(header.map(csvEscape).join(","));

    for (const ind of indicators) {
      const row = [ind.label];
      for (const t of ordered) {
        const r = treatments.find((x) => x.name === t.name);
        let value = "";
        if (ind.key === "pvBenefits") {
          value = Number.isNaN(r.pvBenefits) ? "" : r.pvBenefits.toFixed(2);
        } else if (ind.key === "pvTotalCosts") {
          value = Number.isNaN(r.pvTotalCosts) ? "" : r.pvTotalCosts.toFixed(2);
        } else if (ind.key === "npv") {
          value = Number.isNaN(r.npv) ? "" : r.npv.toFixed(2);
        } else if (ind.key === "bcr") {
          value = Number.isNaN(r.bcr) ? "" : r.bcr.toFixed(4);
        } else if (ind.key === "roi") {
          value = Number.isNaN(r.roi) ? "" : r.roi.toFixed(2);
        } else if (ind.key === "rank") {
          value = r.rank;
        } else if (ind.key === "deltaNpv") {
          value = Number.isNaN(r.deltaNpv) ? "" : r.deltaNpv.toFixed(2);
        } else if (ind.key === "deltaPvCosts") {
          value = Number.isNaN(r.deltaPvCosts) ? "" : r.deltaPvCosts.toFixed(2);
        }
        row.push(value);
      }
      lines.push(row.map(csvEscape).join(","));
    }

    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;"
    });
    downloadBlob(blob, safeFilename("comparison_to_control","csv"));
    showToast("Comparison-to-control results (CSV) downloaded.", "success");
  }

  function csvEscape(value) {
    if (value === null || value === undefined) return "";
    const s = String(value);
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 0);
  }

  function ensureResultsReady(contextLabel = "this action") {
    try {
      if (!state || !state.headers || !state.rows) {
        showToast("No dataset is loaded. Load data first, then run analysis.", "error");
        return false;
      }
      if (!state.headers.length || !state.rows.length) {
        showToast("No dataset is loaded. Load data first, then run analysis.", "error");
        return false;
      }
      // Always recompute to keep exports consistent with the current settings.
      computeCBA();
      const hasTreatments = state.results && Array.isArray(state.results.treatments) && state.results.treatments.length > 0;
      const hasComparison = state.results && Array.isArray(state.results.comparison) && state.results.comparison.length > 0;
      if (!hasTreatments) {
        showToast(`No treatment results are available for ${contextLabel}. Check that your data includes at least one treatment row.`, "error");
        return false;
      }
      // Comparison table can be empty in indicative mode; allow summary exports regardless.
      return { hasTreatments, hasComparison };
    } catch (err) {
      console.error(err);
      showToast(`Could not prepare results for ${contextLabel}. Check your data and try again.`, "error");
      return false;
    }
  }

  function safeFilename(base, ext) {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    return `${base}_${stamp}.${ext}`;
  }



  function buildWordReportHtml() {
    const now = new Date();
    const stamp = now.toLocaleString("en-AU");
    const fileName = state.uploadMeta && state.uploadMeta.fileName ? state.uploadMeta.fileName : "Not recorded";
    const version = state.version || "1.0";

    const { treatments, control, price, years, persistenceYears, discountRate } = state.results || {};
    if (!treatments || !treatments.length || !control) return null;

    const ranked = treatments.slice();
    const best = ranked.find((t) => !t.isControl) || null;

    const headline = best
      ? `${escapeHtml(best.name)} ranks first on total profit over time per hectare (${formatCurrency(best.npv)}), which is ${formatCurrency(best.deltaNpv)} relative to the control.`
      : "No ranked treatments are available.";

    const costSentence = best
      ? `Compared with the control, this treatment changes total discounted costs by ${formatCurrency(best.deltaPvCosts)} per hectare.`
      : "";

    const bcrText = best && !Number.isNaN(best.bcr) ? best.bcr.toFixed(2) : "Not available";

    const interpretation = best
      ? `This result reflects the balance of measured yield and costs in the dataset. A positive change versus the control means the treatment delivered higher total profit over the selected time horizon under the assumptions used.`
      : `The tool could not rank treatments because key values were missing. Check that yield and cost fields are present for the treatments you want to compare.`;

    const topRows = ranked.filter((t) => !t.isControl).slice(0, 8).map((t) => `
      <tr>
        <td>${t.rank}</td>
        <td>${escapeHtml(t.name)}</td>
        <td>${formatCurrency(t.npv)}</td>
        <td>${formatCurrency(t.deltaNpv)}</td>
        <td>${formatCurrency(t.deltaPvCosts)}</td>
        <td>${Number.isNaN(t.bcr) ? "Not available" : t.bcr.toFixed(2)}</td>
      </tr>`).join("");

    const assumptionsBox = `
      <table class="mini">
        <tr><th>Grain price</th><td>${formatCurrency(price)} per tonne</td></tr>
        <tr><th>Time horizon</th><td>${years} years</td></tr>
        <tr><th>Benefit persistence</th><td>${persistenceYears} years</td></tr>
        <tr><th>Discount rate</th><td>${Number.isNaN(discountRate) ? "Not available" : discountRate.toFixed(2)} percent</td></tr>
      </table>`;

    const auditBox = `
      <table class="mini">
        <tr><th>File</th><td>${escapeHtml(fileName)}</td></tr>
        <tr><th>Exported</th><td>${escapeHtml(stamp)}</td></tr>
        <tr><th>Rows used</th><td>${state.rows ? state.rows.length : "Not available"}</td></tr>
        <tr><th>Treatments detected</th><td>${state.treatments ? state.treatments.length : "Not available"}</td></tr>
        <tr><th>Reference control</th><td>${escapeHtml(control.name || state.controlName || "")}</td></tr>
        <tr><th>Tool version</th><td>${escapeHtml(version)}</td></tr>
      </table>`;

    const chart1 = document.getElementById("netProfitChart");
    const chart2 = document.getElementById("costsBenefitsChart");
    const chart1Img = chart1 && chart1.toDataURL ? chart1.toDataURL("image/png") : null;
    const chart2Img = chart2 && chart2.toDataURL ? chart2.toDataURL("image/png") : null;

    const chartHtml = `
      <h2>Charts</h2>
      ${chart1Img ? `<h3>Net profit compared with control</h3><img class="chart-img" src="${chart1Img}" alt="Net profit compared with control">` : ""}
      ${chart2Img ? `<h3>Total discounted costs and benefits</h3><img class="chart-img" src="${chart2Img}" alt="Total discounted costs and benefits">` : ""}`;

    return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Trial Cost Benefit Decision Aid</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #1a1a1a; line-height: 1.5; margin: 28px; }
  h1 { font-size: 22px; margin: 0 0 8px; }
  h2 { font-size: 16px; margin: 22px 0 8px; }
  h3 { font-size: 13px; margin: 14px 0 6px; }
  p { margin: 0 0 10px; }
  .muted { color: #4f4f4f; }
  .mini { border-collapse: collapse; width: 100%; margin: 8px 0 16px; }
  .mini th, .mini td { border: 1px solid #d0d0d0; padding: 6px 8px; text-align: left; vertical-align: top; }
  .mini th { background: #f5f5f5; width: 32%; }
  .report-table { border-collapse: collapse; width: 100%; margin: 10px 0 16px; }
  .report-table th, .report-table td { border: 1px solid #d0d0d0; padding: 6px 8px; text-align: left; vertical-align: top; }
  .report-table th { background: #f5f5f5; }
  .chart-img { max-width: 100%; height: auto; border: 1px solid #d0d0d0; padding: 6px; margin: 6px 0 14px; }
  .report-footer { margin-top: 26px; border-top: 2px solid #d0d0d0; padding-top: 10px; }
</style>
</head>
<body>
  <h1>Trial Cost Benefit Decision Aid</h1>
  <p class="muted">Reference control: ${escapeHtml(control.name || state.controlName || "")}</p>

  <h2>Executive summary</h2>
  <p><strong>Headline result:</strong> ${headline}</p>
  <p><strong>Cost change relative to control:</strong> ${escapeHtml(costSentence)} <strong>Benefit per dollar spent:</strong> ${escapeHtml(bcrText)}.</p>
  <p>${escapeHtml(interpretation)}</p>

  <h2>Top ranked treatments</h2>
  <table class="report-table">
    <thead>
      <tr>
        <th>Rank</th>
        <th>Treatment</th>
        <th>Total profit over time</th>
        <th>Change vs control</th>
        <th>Change in costs vs control</th>
        <th>Benefit per dollar spent</th>
      </tr>
    </thead>
    <tbody>
      ${topRows}
    </tbody>
  </table>

  <h2>Assumptions used</h2>
  ${assumptionsBox}

  <h2>Audit trail</h2>
  ${auditBox}

  ${chartHtml}

  <div class="report-footer">
    <p><strong>Trial Cost Benefit Decision Aid</strong></p>
    <p>Project partner logos</p>
  </div>
</body>
</html>`;
  }

  function exportWordReport() {
    const ready = ensureResultsReady("building the Word report");
    if (!ready) return;

    const html = buildWordReportHtml();
    if (!html) {
      showToast("No results available to build the report.", "error");
      return;
    }
    const blob = new Blob([html], { type: "application/msword;charset=utf-8;" });
    downloadBlob(blob, safeFilename("cba_report","doc"));
    showToast("Word report downloaded.", "success");
  }


  function exportWorkbook() {
    const ready = ensureResultsReady("exporting the Excel workbook");
    if (!ready) return;

    if (!window.XLSX) {
      showToast("Excel library not available.", "error");
      return;
    }
    if (!state.headers.length || !state.rows.length) {
      showToast("No dataset loaded for workbook export.", "error");
      return;
    }
    const wb = XLSX.utils.book_new();

    // Sheet 1: Cleaned dataset
    const dataSheetAoA = [state.headers.slice()];
    for (const row of state.rows) {
      dataSheetAoA.push(
        state.headers.map((h) =>
          row[h] === undefined || row[h] === null ? "" : row[h]
        )
      );
    }
    const wsData = XLSX.utils.aoa_to_sheet(dataSheetAoA);
    XLSX.utils.book_append_sheet(wb, wsData, "Dataset");

    // Sheet 2: Treatment summary
    const { treatments } = state.results;
    if (treatments && treatments.length) {
      const summaryAoA = [
        [
          "Treatment name",
          "Is control",
          "Average yield (t per ha)",
          "Average variable cost (per ha)",
          "Average capital cost (per ha)",
          "Total benefits over time (discounted)",
          "Total costs over time (discounted)",
          "Net profit over time",
          "Benefit per dollar spent",
          "Return on investment (percent)",
          "Rank",
          "Difference in net profit vs control",
          "Difference in total cost vs control"
        ]
      ];

      for (const t of treatments) {
        summaryAoA.push([
          t.name,
          t.isControl ? "TRUE" : "FALSE",
          Number.isNaN(t.avgYield) ? "" : t.avgYield,
          Number.isNaN(t.avgVarCost) ? "" : t.avgVarCost,
          Number.isNaN(t.avgCapCost) ? "" : t.avgCapCost,
          Number.isNaN(t.pvBenefits) ? "" : t.pvBenefits,
          Number.isNaN(t.pvTotalCosts) ? "" : t.pvTotalCosts,
          Number.isNaN(t.npv) ? "" : t.npv,
          Number.isNaN(t.bcr) ? "" : t.bcr,
          Number.isNaN(t.roi) ? "" : t.roi,
          t.rank,
          Number.isNaN(t.deltaNpv) ? "" : t.deltaNpv,
          Number.isNaN(t.deltaPvCosts) ? "" : t.deltaPvCosts
        ]);
      }

      const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoA);
      XLSX.utils.book_append_sheet(wb, wsSummary, "Treatment summary");
    }

    // Sheet 3: Comparison to control
    const compAoA = [];
    const indicators = [
      { key: "pvBenefits", label: "Total benefits over time (discounted)" },
      { key: "pvTotalCosts", label: "Total costs over time (discounted)" },
      { key: "npv", label: "Net profit over time" },
      { key: "bcr", label: "Benefit per dollar spent" },
      { key: "roi", label: "Return on investment (percent)" },
      { key: "rank", label: "Overall ranking" },
      {
        key: "deltaNpv",
        label: "Difference in net profit compared with control"
      },
      {
        key: "deltaPvCosts",
        label: "Difference in total cost compared with control"
      }
    ];

    if (treatments && treatments.length) {
      const control = treatments.find((t) => t.isControl) || treatments[0];
      const nonControl = treatments.filter((t) => !t.isControl);
      const ordered = [control, ...nonControl];

      const headerRow = ["What is measured"];
      for (const t of ordered) {
        headerRow.push(t.isControl ? "Control (baseline)" : t.name);
      }
      compAoA.push(headerRow);

      for (const ind of indicators) {
        const row = [ind.label];
        for (const t of ordered) {
          const r = treatments.find((x) => x.name === t.name);
          let v = "";
          if (ind.key === "pvBenefits") v = r.pvBenefits;
          else if (ind.key === "pvTotalCosts") v = r.pvTotalCosts;
          else if (ind.key === "npv") v = r.npv;
          else if (ind.key === "bcr") v = r.bcr;
          else if (ind.key === "roi") v = r.roi;
          else if (ind.key === "rank") v = r.rank;
          else if (ind.key === "deltaNpv") v = r.deltaNpv;
          else if (ind.key === "deltaPvCosts") v = r.deltaPvCosts;
          row.push(v);
        }
        compAoA.push(row);
      }

      const wsComp = XLSX.utils.aoa_to_sheet(compAoA);
      XLSX.utils.book_append_sheet(wb, wsComp, "Comparison to control");
    }

    XLSX.writeFile(wb, safeFilename("cba_results","xlsx"));
    showToast("Excel workbook downloaded.", "success");
  }

  // =========================
  // 6) DATA LOAD & COMMIT
  // =========================

  async function loadDefaultDataset() {
    try {
      const response = await fetch("faba_beans_trial_clean_named.tsv", {
        cache: "no-cache"
      });
      if (!response.ok) {
        throw new Error("Default dataset could not be fetched.");
      }
      const text = await response.text();
      commitParsedData(text, "Example data loaded. Next: review results.", { fileName: "faba_beans_trial_clean_named.tsv", uploadedAt: new Date().toISOString() });
    } catch (err) {
      console.error(err);
      showToast(
        "Could not load default dataset. You can still upload or paste data.",
        "error"
      );
    }
  }

  function commitParsedData(text, successMessage, meta) {
    const parsed = parseDelimitedText(text);
    state.rawText = text;
    state.headers = parsed.headers;
    state.rows = parsed.rows;

    if (meta && typeof meta === "object") {
      state.uploadMeta = {
        fileName: meta.fileName || state.uploadMeta.fileName,
        uploadedAt: meta.uploadedAt || new Date().toISOString()
      };
    }

    aggregateTreatments();
    computeCBA();
    renderAll();

    if (successMessage) {
      showToast(successMessage, "success");
    }
  }

  // =========================
  // 7) UI WIRING
  // =========================

  function onTabClick(event) {
    const button = event.currentTarget;
    const tabId = button.getAttribute("data-tab");
    if (!tabId) return;

    document.querySelectorAll(".tab-button").forEach((btn) => {
      btn.classList.toggle("active", btn === button);
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === tabId);
    });
  }

  function onApplyScenario() {
    const priceInput = document.getElementById("pricePerTonne");
    const yearsInput = document.getElementById("years");
    const persInput = document.getElementById("persistenceYears");
    const discInput = document.getElementById("discountRate");
    const controlSelect = document.getElementById("controlChoice");

    if (priceInput) {
      state.params.pricePerTonne = parseNumber(priceInput.value) || 0;
    }
    if (yearsInput) {
      state.params.years = parseInt(yearsInput.value, 10) || 1;
    }
    if (persInput) {
      state.params.persistenceYears =
        parseInt(persInput.value, 10) || state.params.years;
    }
    if (discInput) {
      state.params.discountRate = parseNumber(discInput.value) || 0;
    }
    if (controlSelect && controlSelect.value) {
      state.controlName = controlSelect.value;
    }

    computeCBA();
    renderAll();
    showToast("Scenario settings updated.", "success");
  }

  function onFileInputChange(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    state.pendingFile = file;
    state.pendingText = null;
    showToast(`Selected: ${escapeHtml(file.name)}. Next: validate or upload.`, "info");
  }


  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(String(e.target.result || ""));
      reader.onerror = () => reject(new Error("File could not be read."));
      reader.readAsText(file);
    });
  }

  function parseTabularTextToPreview(text) {
    const cleaned = String(text || "").trim();
    if (!cleaned) return { ok: false, reason: "The file is empty." };

    const delimiter = cleaned.includes("\t") ? "\t" : ",";
    const lines = cleaned.split(/\r?\n/).filter((l) => String(l).trim().length);
    if (lines.length < 2) return { ok: false, reason: "The file needs a header row and at least one data row." };

    const headers = lines[0].split(delimiter).map((h) => String(h).trim());
    return { ok: true, delimiter, headers, rowCount: lines.length - 1 };
  }

  function normaliseHeaderName(h) {
    return String(h || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "_")
      .replace(/[^a-z0-9_]/g, "");
  }

  function mapHeadersToCanonical(headers) {
    const canonical = CANONICAL_TEMPLATE_HEADERS;
    const canonicalNorm = new Map(canonical.map((h) => [normaliseHeaderName(h), h]));
    const mapping = {};
    const unmapped = [];

    for (const h of headers) {
      const n = normaliseHeaderName(h);
      if (canonicalNorm.has(n)) mapping[h] = canonicalNorm.get(n);
      else unmapped.push(h);
    }

    const coreAliases = {
      yield: "yield_t_ha",
      yieldtha: "yield_t_ha",
      treatment: "amendment_name",
      treatmentname: "amendment_name",
      replicate: "replicate_id",
      control: "practice_change_code",
      controlflag: "practice_change_code",
      totalcostperha: "total_cost_per_ha_raw"
    };

    for (const h of headers) {
      const n = normaliseHeaderName(h);
      if (!mapping[h] && coreAliases[n] && canonical.includes(coreAliases[n])) mapping[h] = coreAliases[n];
    }

    return { mapping, unmapped };
  }

  function renderPreviewPanel(summary, issues) {
    const box = document.getElementById("dataPreviewSummary");
    const list = document.getElementById("dataPreviewIssues");
    if (box) {
      box.innerHTML = `Detected columns: <strong>${summary.detectedColumns}</strong><br/>Rows: <strong>${summary.rowCount}</strong><br/>Unique treatments: <strong>${summary.uniqueTreatments}</strong><br/>Rows marked as control: <strong>${summary.controlRows}</strong>`;
    }
    if (list) {
      list.innerHTML = "";
      if (!issues.length) {
        const ok = document.createElement("div");
        ok.className = "issue issue-ok";
        ok.textContent = "No issues detected in the preview.";
        list.appendChild(ok);
        return;
      }
      for (const it of issues) {
        const div = document.createElement("div");
        div.className = `issue ${it.level === "error" ? "issue-error" : "issue-warn"}`;
        div.innerHTML = `<strong>${escapeHtml(it.title)}</strong><div class="small">${escapeHtml(it.detail)}</div>`;
        list.appendChild(div);
      }
    }
  }

  

  function renderHeaderMappingPanel(originalHeaders, mappingInfo) {
    const panel = document.getElementById("headerMappingPanel");
    const table = document.getElementById("headerMappingTable");
    if (!panel || !table) return;

    const mapping = (mappingInfo && mappingInfo.mapping) ? mappingInfo.mapping : {};
    const rows = [];
    const changed = [];

    for (const h of originalHeaders) {
      const to = mapping[h] || "";
      const from = h;
      if (to && to !== from) changed.push({ from, to });
      rows.push({ from, to: to || "(unmapped)" });
    }

    if (!changed.length) {
      panel.hidden = true;
      state.pendingHeaderMapping = null;
      state.headerMappingAccepted = false;
      return;
    }

    table.innerHTML = `
      <thead><tr><th>In your file</th><th>Used by the tool</th></tr></thead>
      <tbody>
        ${rows
          .filter((r) => r.to !== "(unmapped)")
          .map((r) => `<tr><td>${escapeHtml(r.from)}</td><td>${escapeHtml(r.to)}</td></tr>`)
          .join("")}
      </tbody>
    `;

    panel.hidden = false;
    state.pendingHeaderMapping = mappingInfo;
    state.headerMappingAccepted = false;
  }

  function setDataReadiness(level, detail) {
    const badge = document.getElementById("dataReadinessBadge");
    const text = document.getElementById("dataReadinessDetail");
    const panel = document.getElementById("aiFixPanel");
    if (!badge || !text || !panel) return;
    panel.hidden = false;
    badge.className = `badge badge-${level}`;
    badge.textContent = level === "green" ? "Ready" : level === "amber" ? "Indicative" : "Needs fixes";
    text.textContent = detail || "";
  }

  function renderAiFixSuggestions(items) {
    const list = document.getElementById("aiFixSuggestions");
    const panel = document.getElementById("aiFixPanel");
    if (!list || !panel) return;
    panel.hidden = false;
    list.innerHTML = "";
    const issues = items || [];
    if (!issues.length) {
      const ok = document.createElement("div");
      ok.className = "issue issue-ok";
      ok.innerHTML = "<strong>No common formatting problems detected</strong><div class='small'>You can upload and run the analysis.</div>";
      list.appendChild(ok);
      return;
    }
    for (const it of issues) {
      const div = document.createElement("div");
      div.className = `issue ${it.level === "error" ? "issue-error" : "issue-warn"}`;
      div.innerHTML = `<strong>${escapeHtml(it.title)}</strong><div class="small">${escapeHtml(it.detail)}</div>`;
      list.appendChild(div);
    }
  }

  function buildCleanedDatasetText(text, delimiter, originalHeaders, mappingInfo) {
    const lines = String(text || "").split(/\r?\n/).filter((l) => String(l).trim().length);
    if (lines.length < 2) return null;

    const mapping = (mappingInfo && mappingInfo.mapping) ? mappingInfo.mapping : {};
    const headers = originalHeaders.map((h) => mapping[h] || h);

    const out = [];
    out.push(headers.join("\t"));

    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(delimiter);
      const row = [];
      for (let j = 0; j < originalHeaders.length; j++) {
        const raw = j < parts.length ? parts[j] : "";
        row.push(stripNumericFormatting(raw));
      }
      out.push(row.join("\t"));
    }
    return out.join("\n");
  }

  function analyseForFixes(text, delimiter, headers, sampleRows) {
    const issues = [];
    const normHeaders = headers.map((h) => normaliseHeaderName(h));

    // Check for duplicate or blank headers
    const seen = new Set();
    for (const h of normHeaders) {
      if (!h) issues.push({ level: "error", title: "Blank column header", detail: "Ensure every column has a header in the first row." });
      if (seen.has(h)) issues.push({ level: "warn", title: "Duplicate column header", detail: "Two columns share the same header. Rename one of them to avoid confusion." });
      seen.add(h);
    }

    // Detect likely merged header rows
    const headerLine = String(text || "").split(/\r?\n/)[0] || "";
    if (headerLine.includes(",") && delimiter === "\t") {
      issues.push({
        level: "warn",
        title: "Header row contains commas",
        detail: "Your file looks like a tab separated file but the header includes commas. Check for merged cells or exported formatting."
      });
    }

    // Detect money formatting and thousands separators in sample
    let commaNumbers = 0;
    let moneyStrings = 0;
    let negatives = 0;

    for (const r of sampleRows) {
      for (const key of Object.keys(r)) {
        const v = r[key];
        const s = String(v || "");
        if (/,\d{3}/.test(s)) commaNumbers++;
        if (looksLikeMoneyString(s)) moneyStrings++;
        const num = parseNumber(stripNumericFormatting(s));
        if (Number.isFinite(num) && num < 0) negatives++;
      }
    }

    if (moneyStrings > 0) {
      issues.push({ level: "warn", title: "Currency symbols detected", detail: "If costs include $ signs, the tool will strip them when cleaning. Check that costs are per hectare in dollars." });
    }
    if (commaNumbers > 0) {
      issues.push({ level: "warn", title: "Thousands separators detected", detail: "If numbers include commas, the tool will strip commas when cleaning. Check that decimal points are correct." });
    }
    if (negatives > 0) {
      issues.push({ level: "warn", title: "Negative values detected", detail: "Negative yields or costs can indicate a data entry mistake. Check those rows before reporting." });
    }

    // Unit checks using mapped columns
    const mappingInfo = mapHeadersToCanonical(headers);
    const mappedHeaders = Object.values(mappingInfo.mapping);
    const columnMap = detectColumnMap(mappedHeaders.length ? mappedHeaders : headers);

    const yieldCol = columnMap.yield;
    const costCol = columnMap.variableCost || columnMap.capitalCost;

    if (yieldCol) {
      const yMed = median(sampleRows.map((r) => r[yieldCol]));
      if (Number.isFinite(yMed) && yMed > 50) {
        issues.push({
          level: "warn",
          title: "Yield looks high for tonnes per hectare",
          detail: "The yield values look more like kilograms per hectare. If your data are in kg/ha, convert to t/ha by dividing by 1,000."
        });
      }
    }

    if (costCol) {
      const cMed = median(sampleRows.map((r) => r[costCol]));
      if (Number.isFinite(cMed) && cMed > 20000) {
        issues.push({
          level: "warn",
          title: "Costs look high",
          detail: "Costs above $20,000 per hectare can indicate cents instead of dollars, or costs for a larger area. Check units and scaling."
        });
      }
      if (Number.isFinite(cMed) && cMed > 0 && cMed < 5) {
        issues.push({
          level: "warn",
          title: "Costs look very small",
          detail: "Costs below $5 per hectare may indicate missing values or units such as dollars per tonne. Confirm the cost definition matches the template."
        });
      }
    }

    // Control marker check
    if (columnMap.isControl) {
      const ctrl = sampleRows.filter((r) => parseBoolean(r[columnMap.isControl]) || String(r[columnMap.isControl]).toLowerCase().includes("control")).length;
      if (ctrl === 0) {
        issues.push({ level: "warn", title: "No control rows detected in sample", detail: "Ensure at least one row is marked as control or nominate the control after upload." });
      }
    } else {
      issues.push({ level: "warn", title: "No control marker column detected", detail: "Add a control flag column, or upload then nominate the control using the control selector." });
    }

    // Readiness score
    const hasTreatment = !!columnMap.treatmentName;
    const hasYield = !!columnMap.yield;
    const readiness = hasTreatment && hasYield ? (issues.some((i) => i.level === "error") ? "red" : issues.length ? "amber" : "green") : "red";
    const detail =
      readiness === "green"
        ? "Core columns detected. You should be able to run the full analysis."
        : readiness === "amber"
        ? "Core columns detected, but some checks suggest the results may be indicative until issues are addressed."
        : "Missing core columns. Use the template or accept the suggested mapping.";

    return { issues, readiness, detail, mappingInfo, columnMap };
  }

  function openAiSite(url) {
    try {
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      window.open(url, "_blank");
    }
  }

  async function copyToClipboard(text, silent = false) {
    const t = String(text || "");
    if (!t) {
      if (!silent) showToast("Nothing to copy yet. Run the analysis first.", "warning");
      return false;
    }
    try {
      await navigator.clipboard.writeText(t);
      if (!silent) showToast("Copied to clipboard.", "success");
      return true;
    } catch (e) {
      // fallback
      const ta = document.createElement("textarea");
      ta.value = t;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        if (!silent) showToast("Copied to clipboard.", "success");
        return true;
      } catch (err) {
        if (!silent) showToast("Copy failed. Select the text and copy manually.", "error");
      } finally {
        document.body.removeChild(ta);
      }
    }
    return false;
  }

  function buildFarmerExplanationPrompt() {
  if (!state.results || !state.results.treatments || !state.results.treatments.length || !state.controlName) return "";
  const sorted = [...state.results.treatments].sort((a, b) => (b.npvDelta || 0) - (a.npvDelta || 0));
  const top = sorted[0];
  const headlineGain = formatCurrency(top.npvDelta);
  const topCostChange = formatCurrency(top.pvCostDelta);
  const topBenefitChange = formatCurrency(top.pvBenefitDelta);

  const indicativeLine = state.flags.indicative
    ? `Caution: results are indicative because ${state.flags.indicativeReasons.join("; ")}.`
    : "Caution: results depend on the data and assumptions used.";

  const assumptions = `Assumptions used in the tool: grain price ${formatCurrency(state.params.pricePerTonne)} per tonne; time horizon ${state.params.years} years; discount rate ${state.params.discountRate} percent.`;

  return [
    "Write a short explanation for farmers of these trial economic results. Use Australian spelling, no em dash, and plain language. Keep the focus on what to do with the results rather than economic theory.",
    "",
    "How the tool works:",
    `- The control is "${state.controlName}".`,
    "- Multiple rows per treatment are treated as replicates and averaged.",
    "- Outputs compare the average of each treatment with the average of the control.",
    "",
    "Headline result:",
    `- The top ranked treatment by net present value relative to the control is "${top.name}".`,
    `- Compared with the control, this treatment changes net present value by ${headlineGain} per hectare.`,
    `- The change in present value of costs is ${topCostChange} per hectare and the change in present value of benefits is ${topBenefitChange} per hectare.`,
    "",
    assumptions,
    indicativeLine,
    "",
    "Write one paragraph for the headline and one short paragraph explaining how to interpret the ranking and what to check in the data."
  ].join("\n");
}

  function buildReportingPrompt(kind) {
    const base = buildAiBriefingPrompt();
    if (!base) return "";
    const style =
      kind === "onepager"
        ? "Write a one page grower group summary."
        : kind === "extension"
        ? "Write a two page extension note suitable for distribution."
        : "Create slide ready text for a 5 to 7 slide deck.";
    return `${style}
Use Australian spelling. No em dash.

${base}`;
  }

  function answerAskTool(question) {
    const q = String(question || "").trim().toLowerCase();
    const reasons = [];

    if (!state.rows || !state.rows.length) reasons.push("No data are loaded yet. Load the default dataset or upload your file.");
    if (!state.controlName) reasons.push("No control is selected. Use the control selector in the Data and settings tab.");
    if (!state.results || !state.results.treatments || !state.results.treatments.length) reasons.push("No analysis results are available. Go to Results and click Run analysis.");

    if (q.includes("leaderboard") && q.includes("empty")) {
      if (!state.rows || !state.rows.length) return "The leaderboard is empty because no data are loaded. Load the default dataset or upload your file, then run the analysis.";
      if (!state.controlName) return "The leaderboard is empty because a control is not selected. Select the control treatment, then run the analysis.";
      if (!state.results || !state.results.treatments || !state.results.treatments.length) return "The leaderboard is empty because the analysis has not been run yet. Click Run analysis on the Results tab.";
      return "If the leaderboard still looks empty, check that there is at least one treatment row that is not marked as control and that yield and cost columns contain numbers.";
    }

    if (q.includes("upload") || q.includes("load")) {
      return "If your file will not load, start by clicking Validate. Check that the file has a header row, at least one control row, at least one treatment row, and a yield column in tonnes per hectare. If the tool suggests a mapping, accept it and download a cleaned file if needed.";
    }

    if (reasons.length) return reasons.join(" ");

    return "I can help. If you are stuck, check: your control selection, whether you ran the analysis, and whether yield and cost columns contain numbers. Use Validate and the Fix my file panel to identify missing columns or formatting issues.";
  }

  function parseVoiceDescriptionToRows(text) {
    const lines = String(text || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length);
    const rows = [];
    for (const line of lines) {
      // Accept formats such as: Name, yield 2.3 t/ha, annual cost 35, establishment cost 120, control yes
      const lower = line.toLowerCase();
      const namePart = line.split(",")[0].trim();
      const isControl = /\bcontrol\b/.test(lower) && /\b(yes|true|1)\b/.test(lower) ? "true" : /\bcontrol\b/.test(lower) && !/\bno\b/.test(lower) && namePart.toLowerCase().includes("control") ? "true" : "false";

      const yMatch = lower.match(/yield\s*[:=]?\s*([-+]?\d+(?:\.\d+)?)/);
      const aMatch = lower.match(/annual\s*cost\s*[:=]?\s*([-+]?\d+(?:\.\d+)?)/);
      const eMatch = lower.match(/establishment\s*cost\s*[:=]?\s*([-+]?\d+(?:\.\d+)?)/);

      const row = {};
      for (const h of CANONICAL_TEMPLATE_HEADERS) row[h] = "";
      row["amendment_name"] = namePart || "";
      row["practice_change_code"] = isControl === "true" ? "control" : "treatment";
      row["yield_t_ha"] = yMatch ? yMatch[1] : "";
      row["total_cost_per_ha_raw"] = aMatch ? aMatch[1] : "";
      row["cost_amendment_input_per_ha_raw"] = eMatch ? eMatch[1] : "";

      rows.push(row);
    }
    return rows;
  }

  function rowsToTSV(headers, rows) {
    const out = [];
    out.push(headers.join("\t"));
    for (const r of rows) {
      out.push(headers.map((h) => stripNumericFormatting(r[h])).join("\t"));
    }
    return out.join("\n");
  }
async function validateSelectedFile() {
  const file = state.pendingFile;
  if (!file) {
    showToast("Select a file first.", "warning");
    return;
  }

  try {
    const text = await readFileAsText(file);
    state.pendingText = text;

    const preview = parseTabularTextToPreview(text);
    if (!preview.ok) {
      showToast(preview.reason, "error");
      return;
    }

    // Build a small sample to detect issues
    const lines = String(text || "").split(/\r?\n/).filter((l) => String(l).trim().length);
    const sampleLineCount = Math.min(lines.length, 1 + 50);
    const sampleLines = lines.slice(0, sampleLineCount);
    const delimiter = preview.delimiter;
    const headers = preview.headers;

    // Parse sample rows using mapped headers where possible
    const mappingInfo = mapHeadersToCanonical(headers);
    const mappedHeaders = headers.map((h) => mappingInfo.mapping[h] || h);
    const sampleRows = [];
    for (let i = 1; i < sampleLines.length; i++) {
      const parts = sampleLines[i].split(delimiter);
      const row = {};
      for (let j = 0; j < headers.length; j++) {
        row[mappedHeaders[j]] = j < parts.length ? parts[j] : "";
      }
      sampleRows.push(row);
    }

    // Summary
    const columnMap = detectColumnMap(mappedHeaders.length ? mappedHeaders : headers);
    const treatmentCol = columnMap.treatmentName;
    const isCtrlCol = columnMap.isControl;

    const treatments = new Set();
    let controlRows = 0;
    for (const r of sampleRows) {
      const t = treatmentCol ? String(r[treatmentCol] || "").trim() : "";
      if (t) treatments.add(t);
      if (isCtrlCol) {
        const v = String(r[isCtrlCol] || "").trim().toLowerCase();
        if (parseBoolean(v) || v === "control" || v === "yes" || v === "y") controlRows++;
      }
    }

    // Minimum checks for full analysis
    const issues = [];
    if (!columnMap.treatmentName) {
      issues.push({
        level: "error",
        title: "Missing required column",
        detail: "Include a treatment name column. In the template this is amendment_name."
      });
    }
    if (!columnMap.yield) {
      issues.push({
        level: "error",
        title: "Missing required column",
        detail: "Include yield in tonnes per hectare. In the template this is yield_t_ha."
      });
    }

    // Control can be selected in the tool, so it is a warning at validation stage.
    if (!columnMap.isControl) {
      issues.push({
        level: "warn",
        title: "Control marker not detected",
        detail: "You can still upload and select the control in the tool, but it is faster if your file includes a control marker column."
      });
    }

    // Analyse common formatting and unit issues
    const fix = analyseForFixes(text, delimiter, headers, sampleRows);
    const combined = [...issues, ...fix.issues];

    // Render preview summary, mapping confirmation, and fix suggestions
    renderPreviewPanel(
      {
        detectedColumns: headers.length,
        rowCount: preview.rowCount,
        uniqueTreatments: treatments.size ? treatments.size : "Not checked",
        controlRows: controlRows
      },
      combined
    );

    renderHeaderMappingPanel(headers, mappingInfo);

    state.pendingCleanedText = buildCleanedDatasetText(text, delimiter, headers, state.headerMappingAccepted ? mappingInfo : mappingInfo);
    setDataReadiness(fix.readiness, fix.detail);
    renderAiFixSuggestions(fix.issues);

    const status = combined.some((i) => i.level === "error") ? "warning" : "success";
    const msg =
      status === "success"
        ? "Validation passed. You can upload and run the analysis."
        : "Validation found issues. You can still upload, but results may be indicative until core issues are fixed.";

    showToast(msg, status);
  } catch (err) {
    console.error(err);
    showToast("Validation failed. Check the file and try again.", "error");
  }
}


  async function uploadSelectedFile() {
  const file = state.pendingFile;
  if (!file) {
    showToast("Select a file first.", "warning");
    return;
  }

  try {
    const text = await readFileAsText(file);
    state.uploadMeta.fileName = file.name;
    state.uploadMeta.uploadedAt = new Date().toISOString();

    // If a mapping is suggested, require confirmation before upload
    if (state.pendingHeaderMapping && !state.headerMappingAccepted) {
      showToast("Review and accept the detected column mapping before uploading.", "warning");
      const panel = document.getElementById("headerMappingPanel");
      if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    // Apply mapping by rewriting headers to canonical where possible
    let finalText = text;
    if (state.pendingHeaderMapping && state.headerMappingAccepted) {
      const preview = parseTabularTextToPreview(text);
      if (preview.ok) {
        finalText = buildCleanedDatasetText(text, preview.delimiter, preview.headers, state.pendingHeaderMapping) || text;
      }
    }

    commitParsedData(finalText, "Data uploaded successfully. Next: review results.");
    activateTab("resultsTab");
    const status = document.getElementById("runStatus");
    if (status) status.textContent = "Ready. Click Run analysis to update results.";
  } catch (err) {
    console.error(err);
    showToast("Upload failed. Check the file and try again.", "error");
  }
}


  function resetToStart() {
    state.pendingFile = null;
    state.pendingText = null;
    const fileInput = document.getElementById("fileInput");
    if (fileInput) fileInput.value = "";
    const paste = document.getElementById("pasteInput");
    if (paste) paste.value = "";
    loadDefaultDataset();
    activateTab("overviewTab");
    showToast("Reset complete. Example data loaded.", "success");
  }

  function downloadTemplateTSV() {
    const headers = CANONICAL_TEMPLATE_HEADERS;
    const lines = [headers.join("\t")];
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/tab-separated-values;charset=utf-8" });
    downloadBlob(blob, "trial_data_template.tsv");
    showToast("Template downloaded.", "success");
  }


function downloadCleanedPreUploadTSV() {
  const text = state.pendingCleanedText || state.pendingText;
  if (!text) {
    showToast("Validate or upload a file first.", "warning");
    return;
  }
  const blob = new Blob([text], { type: "text/tab-separated-values;charset=utf-8" });
  downloadBlob(blob, safeFilename("cleaned_dataset", "tsv"));
  showToast("Cleaned file downloaded.", "success");
}

function downloadCleanedPreUploadXLSX() {
  if (typeof XLSX === "undefined") {
    showToast("Excel export is unavailable because XLSX is not loaded.", "error");
    return;
  }
  const text = state.pendingCleanedText || state.pendingText;
  if (!text) {
    showToast("Validate or upload a file first.", "warning");
    return;
  }
  const parsed = parseDelimitedText(text);
  const aoa = [parsed.headers, ...parsed.rows.map((r) => parsed.headers.map((h) => r[h]))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "cleaned");
  XLSX.writeFile(wb, safeFilename("cleaned_dataset", "xlsx"));
  showToast("Cleaned Excel file downloaded.", "success");
}

  function populateTemplateGuide() {
    const host = document.getElementById("templateColumnGuide");
    if (!host) return;

    host.innerHTML = "";
    const important = ["amendment_name", "practice_change_code", "replicate_id", "yield_t_ha", "cost_amendment_input_per_ha_raw"];
    const list = document.createElement("ul");
    list.className = "column-guide-list";

    for (const h of important) {
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.className = "col-name";
      label.textContent = h;

      const help = document.createElement("span");
      help.className = "help";
      help.setAttribute("tabindex", "0");
      help.setAttribute("data-tooltip", TEMPLATE_COLUMN_GUIDE[h] || "Enter the value for this column. Leave blank if you do not have it.");
      help.textContent = "?";

      li.appendChild(label);
      li.appendChild(help);
      list.appendChild(li);
    }

    host.appendChild(list);

    const note = document.createElement("div");
    note.className = "small muted";
    note.textContent = "The template includes additional columns to match the example dataset. You can leave unused columns blank.";
    host.appendChild(note);
  }

  function runAnalysis() {
  try {
    aggregateTreatments();
    computeCBA();
    // Maintain flags for indicative outputs
    state.flags.indicative = !!(state.results && state.results.isIndicative);
    state.flags.indicativeReasons = (state.results && state.results.indicativeReasons) ? state.results.indicativeReasons : [];

    // Default reporting prompt to one pager after each run
    state.ai.reportPrompt = buildReportingPrompt("onepager");

    renderAll();

    const status = document.getElementById("runStatus");
    if (status) status.textContent = "Analysis updated.";

    showToast("Analysis complete. Results updated.", "success");
  } catch (err) {
    console.error(err);
    showToast("Analysis failed. Check your data and settings.", "error");
  }
}


  function onLoadPastedClick() {
    const ta = document.getElementById("pasteInput");
    if (!ta) return;
    const text = String(ta.value || "");
    if (!text.trim()) {
      showToast("Paste data before loading.", "warning");
      return;
    }
    try {
      state.uploadMeta.fileName = "pasted_data";
      state.uploadMeta.uploadedAt = new Date().toISOString();
      commitParsedData(text, "Data loaded. Next: review results.");
      activateTab("resultsTab");
      const status = document.getElementById("runStatus");
      if (status) status.textContent = "Ready. Click Run analysis to update results.";
      showToast("Data loaded successfully. Next: review results.", "success");
    } catch (err) {
      console.error(err);
      showToast("Could not load pasted data. Check the format and try again.", "error");
    }
  }

  function onReloadDefaultClick() {
    loadDefaultDataset();
  }

  function onLeaderboardFilterChange() {
    renderLeaderboard();
  }

  function onCopyAiBriefing() {
    const ta = document.getElementById("aiBriefing");
    if (!ta) return;
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    try {
      document.execCommand("copy");
      showToast("AI summary prompt copied.", "success");
    } catch (_) {
      showToast("Could not copy. Select and copy manually.", "error");
    }
  }

  function attachEventListeners() {
    document.querySelectorAll(".tab-button").forEach((btn) => {
      btn.addEventListener("click", onTabClick);
    });

    const applyBtn = document.getElementById("applyScenario");
    if (applyBtn) applyBtn.addEventListener("click", onApplyScenario);

    const btnRun = document.getElementById("btnRunAnalysis");
    if (btnRun) btnRun.addEventListener("click", runAnalysis);

    const fileInput = document.getElementById("fileInput");
    if (fileInput) fileInput.addEventListener("change", onFileInputChange);

    const btnValidate = document.getElementById("btnValidateLocal");
    if (btnValidate) btnValidate.addEventListener("click", validateSelectedFile);

    const btnUpload = document.getElementById("btnUploadFile");
    if (btnUpload) btnUpload.addEventListener("click", uploadSelectedFile);

    const btnTemplateTSV = document.getElementById("btnDownloadTemplateTSV");
    if (btnTemplateTSV) btnTemplateTSV.addEventListener("click", downloadTemplateTSV);

    const btnTemplateXLSX = document.getElementById("btnDownloadTemplateXLSX");
    if (btnTemplateXLSX) btnTemplateXLSX.addEventListener("click", downloadTemplateXLSX);

    const btnExample = document.getElementById("btnLoadExample");
    if (btnExample) btnExample.addEventListener("click", loadDefaultDataset);

    const btnReset = document.getElementById("btnReset");
    if (btnReset) btnReset.addEventListener("click", resetToStart);

    const btnLoadPasted = document.getElementById("btnLoadPasted");
    if (btnLoadPasted)
      btnLoadPasted.addEventListener("click", onLoadPastedClick);

    const btnReloadDefault = document.getElementById("btnReloadDefault");
    if (btnReloadDefault)
      btnReloadDefault.addEventListener("click", onReloadDefaultClick);

    const filterSelect = document.getElementById("leaderboardFilter");
    if (filterSelect)
      filterSelect.addEventListener("change", onLeaderboardFilterChange);

    const btnCleanData = document.getElementById("btnExportCleanData");
    if (btnCleanData)
      btnCleanData.addEventListener("click", exportCleanDatasetTSV);

    const btnSummary = document.getElementById("btnExportSummary");
    if (btnSummary)
      btnSummary.addEventListener("click", exportTreatmentSummaryCSV);

    const btnResults = document.getElementById("btnExportResults");
    if (btnResults)
      btnResults.addEventListener("click", exportComparisonCSV);

    const btnWorkbook = document.getElementById("btnExportWorkbook");
    if (btnWorkbook)
      btnWorkbook.addEventListener("click", exportWorkbook);

    const btnCopyAi = document.getElementById("btnCopyAiBriefing");
    if (btnCopyAi)
      btnCopyAi.addEventListener("click", onCopyAiBriefing);

    // Live scenario updates
    const priceInput = document.getElementById("pricePerTonne");
    const yearsInput = document.getElementById("years");
    const persInput = document.getElementById("persistenceYears");
    const discInput = document.getElementById("discountRate");
    const controlSelect = document.getElementById("controlChoice");

    if (priceInput)
      priceInput.addEventListener("change", onApplyScenario);
    if (yearsInput)
      yearsInput.addEventListener("change", onApplyScenario);
    if (persInput)
      persInput.addEventListener("change", onApplyScenario);
    if (discInput)
      discInput.addEventListener("change", onApplyScenario);
    if (controlSelect)
      controlSelect.addEventListener("change", onApplyScenario);

    const btnWord = document.getElementById("btnExportWordReport");
    if (btnWord) btnWord.addEventListener("click", exportWordReport);

    const btnOpenChatGPT = document.getElementById("btnOpenChatGPT");
    if (btnOpenChatGPT) {
      btnOpenChatGPT.addEventListener("click", () => {
        copyAiBriefingToClipboard(true);
        window.open("https://chatgpt.com/", "_blank", "noopener");
        showToast("Prompt copied. Paste it into ChatGPT.", "success");
      });
    }

    const btnOpenCopilot = document.getElementById("btnOpenCopilot");
    if (btnOpenCopilot) {
      btnOpenCopilot.addEventListener("click", () => {
        copyAiBriefingToClipboard(true);
        window.open("https://copilot.microsoft.com/", "_blank", "noopener");
        showToast("Prompt copied. Paste it into Copilot.", "success");
      });
    }


// Header mapping confirmation
const btnAcceptMap = document.getElementById("btnAcceptHeaderMapping");
if (btnAcceptMap) {
  btnAcceptMap.addEventListener("click", () => {
    state.headerMappingAccepted = true;
    showToast("Mapping accepted. Upload will use canonical column names.", "success");
  });
}
const btnRejectMap = document.getElementById("btnRejectHeaderMapping");
if (btnRejectMap) {
  btnRejectMap.addEventListener("click", () => {
    state.headerMappingAccepted = false;
    state.pendingHeaderMapping = null;
    const panel = document.getElementById("headerMappingPanel");
    if (panel) panel.hidden = true;
    showToast("Using original headers. If upload fails, use the template.", "warning");
  });
}

// Pre upload cleaned downloads
const btnCleanPreTSV = document.getElementById("btnDownloadCleanedPreUploadTSV");
if (btnCleanPreTSV) btnCleanPreTSV.addEventListener("click", downloadCleanedPreUploadTSV);
const btnCleanPreXLSX = document.getElementById("btnDownloadCleanedPreUploadXLSX");
if (btnCleanPreXLSX) btnCleanPreXLSX.addEventListener("click", downloadCleanedPreUploadXLSX);

// Farmer explanation prompt
const btnCopyFarmer = document.getElementById("btnCopyFarmerPrompt");
if (btnCopyFarmer) btnCopyFarmer.addEventListener("click", async () => copyToClipboard(state.ai.farmerPrompt));
const btnOpenFarmerChatGPT = document.getElementById("btnOpenFarmerChatGPT");
if (btnOpenFarmerChatGPT) {
  btnOpenFarmerChatGPT.addEventListener("click", async () => {
    const ok = await copyToClipboard(state.ai.farmerPrompt, true);
    openAiSite("https://chatgpt.com/");
    showToast(ok ? "Prompt copied. Paste it into ChatGPT." : "Open ChatGPT and paste the prompt.", ok ? "success" : "warning");
  });
}
const btnOpenFarmerCopilot = document.getElementById("btnOpenFarmerCopilot");
if (btnOpenFarmerCopilot) {
  btnOpenFarmerCopilot.addEventListener("click", async () => {
    const ok = await copyToClipboard(state.ai.farmerPrompt, true);
    openAiSite("https://copilot.microsoft.com/");
    showToast(ok ? "Prompt copied. Paste it into Copilot." : "Open Copilot and paste the prompt.", ok ? "success" : "warning");
  });
}

// Reporting assistant prompt buttons
const reportTa = document.getElementById("aiReportPrompt");
const setReportPrompt = (kind) => {
  const p = buildReportingPrompt(kind);
  state.ai.reportPrompt = p;
  if (reportTa) reportTa.value = p;
};

const btnOnePager = document.getElementById("btnReportOnePager");
if (btnOnePager) btnOnePager.addEventListener("click", () => setReportPrompt("onepager"));
const btnExtNote = document.getElementById("btnReportExtensionNote");
if (btnExtNote) btnExtNote.addEventListener("click", () => setReportPrompt("extension"));
const btnSlides = document.getElementById("btnReportSlides");
if (btnSlides) btnSlides.addEventListener("click", () => setReportPrompt("slides"));

const btnCopyReport = document.getElementById("btnCopyReportPrompt");
if (btnCopyReport) btnCopyReport.addEventListener("click", async () => copyToClipboard(state.ai.reportPrompt));
const btnOpenReportChatGPT = document.getElementById("btnOpenReportChatGPT");
if (btnOpenReportChatGPT) {
  btnOpenReportChatGPT.addEventListener("click", async () => {
    const ok = await copyToClipboard(state.ai.reportPrompt, true);
    openAiSite("https://chatgpt.com/");
    showToast(ok ? "Prompt copied. Paste it into ChatGPT." : "Open ChatGPT and paste the prompt.", ok ? "success" : "warning");
  });
}
const btnOpenReportCopilot = document.getElementById("btnOpenReportCopilot");
if (btnOpenReportCopilot) {
  btnOpenReportCopilot.addEventListener("click", async () => {
    const ok = await copyToClipboard(state.ai.reportPrompt, true);
    openAiSite("https://copilot.microsoft.com/");
    showToast(ok ? "Prompt copied. Paste it into Copilot." : "Open Copilot and paste the prompt.", ok ? "success" : "warning");
  });
}

// Ask the tool
const btnAsk = document.getElementById("btnAskTool");
const btnAskCopy = document.getElementById("btnCopyAskTool");
const askInput = document.getElementById("askToolInput");
const askOut = document.getElementById("askToolOutput");

const runAsk = () => {
  const ans = answerAskTool(askInput ? askInput.value : "");
  state.ai.askAnswer = ans;
  if (askOut) {
    askOut.textContent = ans;
    askOut.hidden = false;
  }
  showToast("Answer updated.", "success");
};

if (btnAsk) btnAsk.addEventListener("click", runAsk);
if (btnAskCopy) btnAskCopy.addEventListener("click", async () => copyToClipboard(state.ai.askAnswer));

// Scenario coach
const btnRunCoach = document.getElementById("btnRunCoach");
const btnApplyCoach = document.getElementById("btnApplyCoach");
const coachOut = document.getElementById("coachOutput");

const buildCoach = () => {
  const controlName = (document.getElementById("coachControl") || {}).value || "";
  const years = parseInt((document.getElementById("coachYears") || {}).value || "10", 10);
  const discount = parseFloat((document.getElementById("coachDiscount") || {}).value || "5");
  const units = (document.getElementById("coachUnits") || {}).value || "t_ha";
  const costs = (document.getElementById("coachCosts") || {}).value || "both";

  const tips = [];
  if (controlName) tips.push(`Use "${controlName}" as your control label, and ensure at least one row is marked as control.`);
  tips.push(`Set the time horizon to ${years} years and discount rate to ${discount} percent if that matches your reporting needs.`);
  if (units === "kg_ha") tips.push("Your yields are in kilograms per hectare. Convert to tonnes per hectare by dividing by 1,000 before upload.");
  if (costs === "annual") tips.push("If you only have annual costs, leave establishment cost columns blank. The tool can still run an indicative analysis.");
  if (costs === "est") tips.push("If you only have establishment costs, leave annual cost columns blank. The tool can still run an indicative analysis.");

  state.ai.coachSuggestion = { years, discount, controlName };
  if (coachOut) {
    coachOut.innerHTML = `<h3>Suggested next steps</h3><p>${tips.map(escapeHtml).join("</p><p>")}</p>`;
    coachOut.hidden = false;
  }
  showToast("Coaching ready.", "success");
};

if (btnRunCoach) btnRunCoach.addEventListener("click", buildCoach);
if (btnApplyCoach) {
  btnApplyCoach.addEventListener("click", () => {
    if (!state.ai.coachSuggestion) {
      showToast("Run coaching first.", "warning");
      return;
    }
    const yearsInput2 = document.getElementById("years");
    const discInput2 = document.getElementById("discountRate");
    if (yearsInput2) yearsInput2.value = state.ai.coachSuggestion.years;
    if (discInput2) discInput2.value = state.ai.coachSuggestion.discount;
    onApplyScenario();
    showToast("Suggested settings applied.", "success");
  });
}

// Voice input
const btnStartVoice = document.getElementById("btnStartVoice");
const btnStopVoice = document.getElementById("btnStopVoice");
const voiceStatus = document.getElementById("voiceStatus");
const voiceText = document.getElementById("voiceText");
const btnGenVoice = document.getElementById("btnGenerateFromVoice");
const btnDlVoice = document.getElementById("btnDownloadVoiceTemplate");
const voiceOut = document.getElementById("voiceParseOutput");

let recogniser = null;

const setVoiceStatus = (t) => {
  if (voiceStatus) voiceStatus.textContent = t;
};

const startVoice = () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast("Voice input is not supported in this browser.", "warning");
    return;
  }
  recogniser = new SpeechRecognition();
  recogniser.continuous = true;
  recogniser.interimResults = true;
  recogniser.lang = "en-AU";
  recogniser.onresult = (event) => {
    let transcript = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
      if (event.results[i].isFinal) transcript += "\n";
    }
    if (voiceText) voiceText.value = (voiceText.value || "") + transcript;
  };
  recogniser.onerror = () => setVoiceStatus("Voice input error.");
  recogniser.onend = () => setVoiceStatus("Voice input is off.");
  recogniser.start();
  setVoiceStatus("Listening...");
  showToast("Voice input started.", "success");
};

const stopVoice = () => {
  if (recogniser) {
    recogniser.stop();
    recogniser = null;
  }
  setVoiceStatus("Voice input is off.");
};

if (btnStartVoice) btnStartVoice.addEventListener("click", startVoice);
if (btnStopVoice) btnStopVoice.addEventListener("click", stopVoice);

const generateVoiceRows = () => {
  const text = voiceText ? voiceText.value : "";
  const rows = parseVoiceDescriptionToRows(text);
  state.ai.voiceRows = rows;

  if (voiceOut) {
    voiceOut.hidden = false;
    if (!rows.length) {
      voiceOut.textContent = "No treatments could be parsed. Use one treatment per line with yield and cost values.";
    } else {
      voiceOut.textContent = `Parsed ${rows.length} rows. Download the generated template and upload it.`;
    }
  }
  showToast("Template created from description.", "success");
};

if (btnGenVoice) btnGenVoice.addEventListener("click", generateVoiceRows);
if (btnDlVoice) {
  btnDlVoice.addEventListener("click", () => {
    if (!state.ai.voiceRows || !state.ai.voiceRows.length) {
      showToast("Create a template from your description first.", "warning");
      return;
    }
    const tsv = rowsToTSV(CANONICAL_TEMPLATE_HEADERS, state.ai.voiceRows);
    const blob = new Blob([tsv], { type: "text/tab-separated-values;charset=utf-8" });
    downloadBlob(blob, safeFilename("voice_template", "tsv"));
    showToast("Generated template downloaded.", "success");
  });
}

// Privacy toggles
const togglePromptOnly = document.getElementById("togglePromptOnly");
const toggleApiMode = document.getElementById("toggleApiMode");
const apiFields = document.getElementById("apiModeFields");
const apiKey = document.getElementById("apiKey");
const apiEndpoint = document.getElementById("apiEndpoint");

if (togglePromptOnly) {
  togglePromptOnly.addEventListener("change", () => {
    state.privacy.promptOnly = !!togglePromptOnly.checked;
    if (state.privacy.promptOnly) {
      if (toggleApiMode) toggleApiMode.checked = false;
      state.privacy.apiMode = false;
      if (apiFields) apiFields.hidden = true;
    }
    showToast("AI mode updated.", "success");
  });
}

if (toggleApiMode) {
  toggleApiMode.addEventListener("change", () => {
    state.privacy.apiMode = !!toggleApiMode.checked;
    if (state.privacy.apiMode) {
      if (togglePromptOnly) togglePromptOnly.checked = false;
      state.privacy.promptOnly = false;
      if (apiFields) apiFields.hidden = false;
    } else {
      if (apiFields) apiFields.hidden = true;
    }
    showToast("AI mode updated.", "success");
  });
}

if (apiKey) apiKey.addEventListener("input", () => (state.privacy.apiKey = apiKey.value || ""));
if (apiEndpoint) apiEndpoint.addEventListener("input", () => (state.privacy.apiEndpoint = apiEndpoint.value || state.privacy.apiEndpoint));

  }

  function updateAiPanels() {
  const farmerPrompt = buildFarmerExplanationPrompt();
  state.ai.farmerPrompt = farmerPrompt;

  const farmerTa = document.getElementById("aiFarmerPrompt");
  if (farmerTa) farmerTa.value = farmerPrompt;

  const reportTa = document.getElementById("aiReportPrompt");
  if (reportTa && state.ai.reportPrompt) reportTa.value = state.ai.reportPrompt;

  const badge = document.getElementById("indicativeBadge");
  if (badge) badge.style.display = state.flags.indicative ? "inline-flex" : "none";
}

function renderAll() {
    renderOverview();
    renderDataSummaryAndChecks();
    renderControlChoice();
    computeCBA();
    renderLeaderboard();
    renderComparisonTable();
    renderCharts();
    buildAiBriefingPrompt();
    updateAiPanels();
  }

  document.addEventListener("DOMContentLoaded", () => {
    attachEventListeners();
    populateTemplateGuide();
    loadDefaultDataset();
  });
})();
