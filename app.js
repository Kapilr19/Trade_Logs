(() => {
  const $ = (id) => document.getElementById(id);

  const STORAGE_KEYS = {
    trades: "tradelog_local_trades_v1",
    scriptUrl: "tradelog_script_url_v1",
    traderName: "tradelog_trader_name_v1",
    theme: "tradelog_theme_v1",
    installDismissed: "tradelog_install_dismissed_v1"
  };

  const config = window.TRADE_LOG_CONFIG || {};
  const state = {
    rows: [],
    editId: null,
    manualPts: false,
    loading: false,
    syncState: "local", // "local" | "online" | "syncing" | "error"
    scriptUrl: "",
    traderName: "",
    deferredInstallPrompt: null
  };

  const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
  const roundPts = (n) => Math.round(n * 100000) / 100000;
  const fmtMoney = (n) => (n > 0 ? "+" : "") + Math.round(n * 100) / 100;

  function dmy(d) {
    if (!d) return "";
    const parts = String(d).split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : String(d);
  }

  function when(r) {
    const a = (dmy(r.d1) + " " + (r.t1 || "")).trim();
    if (!r.t2) return a;
    const endDatePart = r.d2 && r.d2 !== r.d1 ? dmy(r.d2) + " " : "";
    return `${a} – ${endDatePart}${r.t2}`;
  }

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function msg(text, kind) {
    const el = $("fm");
    el.textContent = text;
    el.className = "msg" + (kind === "err" ? " err" : kind === "ok" ? " ok" : "");
  }

  function settingsMsg(text, kind) {
    const el = $("settingsMsg");
    el.textContent = text;
    el.className = "msg" + (kind === "err" ? " err" : kind === "ok" ? " ok" : "");
  }

  function getStoredUrl() {
    const saved = localStorage.getItem(STORAGE_KEYS.scriptUrl);
    if (saved === "__LOCAL__") return "";
    if (saved && saved.trim()) return saved.trim();
    return String(config.appsScriptUrl || "").trim();
  }

  function setSyncStatus(status, label) {
    state.syncState = status;
    const pill = $("syncPill");
    pill.className = "pill " + (status === "online" ? "online" : status === "error" ? "error" : "local");
    $("syncText").textContent = label;
    $("setupBanner").hidden = Boolean(state.scriptUrl);
  }

  function applyTheme(theme) {
    if (theme === "dark" || theme === "light") {
      document.documentElement.setAttribute("data-theme", theme);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    const labelMap = { auto: "🌓", light: "☀️", dark: "🌙" };
    $("themeBtn").textContent = labelMap[theme] || "🌓";
    $("themeBtn").title = `Theme: ${theme} (click to switch)`;
  }

  function cycleTheme() {
    const current = localStorage.getItem(STORAGE_KEYS.theme) || "auto";
    const order = ["auto", "light", "dark"];
    const next = order[(order.indexOf(current) + 1) % order.length];
    localStorage.setItem(STORAGE_KEYS.theme, next);
    applyTheme(next);
  }

  function fillNow(force) {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const min = String(now.getMinutes()).padStart(2, "0");
    if (force || !$("d1").value) $("d1").value = `${yyyy}-${mm}-${dd}`;
    if (force || !$("t1").value) $("t1").value = `${hh}:${min}`;
  }

  function autoCalcPts() {
    if (state.manualPts) return;
    const e = num($("entry").value);
    const x = num($("exit").value);
    if (e === null || x === null || Number.isNaN(e) || Number.isNaN(x)) return;
    const diff = $("side").value === "Buy" ? x - e : e - x;
    $("pts").value = roundPts(diff);
  }

  function loadLocalTrades() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.trades);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveLocalTrades(trades) {
    localStorage.setItem(STORAGE_KEYS.trades, JSON.stringify(trades));
  }

  async function apiGetTrades(url) {
    const sep = url.includes("?") ? "&" : "?";
    const res = await fetch(`${url}${sep}action=list&_t=${Date.now()}`, {
      method: "GET",
      redirect: "follow"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !data.ok) throw new Error((data && data.error) || "Failed to load trades.");
    return Array.isArray(data.trades) ? data.trades : [];
  }

  async function apiPost(url, payload) {
    // Use text/plain so browsers treat this as a CORS simple request (no OPTIONS preflight),
    // which Google Apps Script Web Apps handle seamlessly.
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !data.ok) throw new Error((data && data.error) || "Request failed.");
    return data;
  }

  async function refreshTrades() {
    state.loading = true;
    $("refreshBtn").disabled = true;

    if (!state.scriptUrl) {
      state.rows = loadLocalTrades();
      setSyncStatus("local", "Local Mode");
      state.loading = false;
      $("refreshBtn").disabled = false;
      render();
      return;
    }

    setSyncStatus("syncing", "Syncing…");
    $("lm").textContent = "Loading from Google Sheet…";
    try {
      state.rows = await apiGetTrades(state.scriptUrl);
      setSyncStatus("online", "Google Sheet");
    } catch (err) {
      setSyncStatus("error", "Sync Error");
      $("lm").textContent = `Could not load Google Sheet: ${err.message}`;
    } finally {
      state.loading = false;
      $("refreshBtn").disabled = false;
      render();
    }
  }

  function getFilteredSortedRows() {
    const q = $("qSearch").value.trim().toLowerCase();
    const fSide = $("qSide").value;
    const fStatus = $("qStatus").value;
    const fBy = $("qBy").value;

    const sorted = [...state.rows].sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
    return sorted.filter((r) => {
      if (fSide && r.side !== fSide) return false;
      if (fStatus && (r.status || "") !== fStatus) return false;
      if (fBy && (r.by || "") !== fBy) return false;
      if (q) {
        const hay = `${r.strat || ""} ${r.by || ""} ${r.status || ""} ${r.side || ""} ${r.d1 || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function updateDatalistsAndFilters(allRows) {
    const strategies = [...new Set(allRows.map((r) => r.strat).filter(Boolean))].sort();
    $("sl").innerHTML = "";
    strategies.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s;
      $("sl").appendChild(opt);
    });

    const currentBy = $("qBy").value;
    const traders = [...new Set(allRows.map((r) => r.by).filter(Boolean))].sort();
    $("qBy").innerHTML = '<option value="">All Traders</option>';
    traders.forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      $("qBy").appendChild(opt);
    });
    if (traders.includes(currentBy)) $("qBy").value = currentBy;
  }

  function renderStats(list) {
    const tot = list.reduce((sum, r) => sum + (Number(r.pnl) || 0), 0);
    const wins = list.filter((r) => Number(r.pnl) > 0).length;
    const losses = list.filter((r) => Number(r.pnl) < 0).length;
    const rate = list.length ? Math.round((wins / list.length) * 100) + "%" : "–";

    const cards = [
      ["Total P&L (USD)", fmtMoney(tot), tot >= 0 ? "g" : "r"],
      ["Trades", list.length, ""],
      ["Wins", wins, "g"],
      ["Losses", losses, "r"],
      ["Win rate", rate, ""]
    ];

    $("stats").innerHTML = cards
      .map((c) => `<div class="st"><span>${c[0]}</span><b class="${c[2]}">${c[1]}</b></div>`)
      .join("");
  }

  function handleDeleteClick(btn, row) {
    if (btn.dataset.confirm) {
      delete btn.dataset.confirm;
      btn.disabled = true;
      btn.textContent = "Deleting…";
      deleteTrade(row.id).catch((err) => {
        msg("Could not delete: " + err.message, "err");
        btn.disabled = false;
        btn.textContent = "Delete";
      });
    } else {
      btn.dataset.confirm = "1";
      btn.textContent = "Sure?";
      setTimeout(() => {
        if (btn.isConnected && btn.dataset.confirm) {
          delete btn.dataset.confirm;
          btn.textContent = "Delete";
        }
      }, 3000);
    }
  }

  function render() {
    updateDatalistsAndFilters(state.rows);
    const list = getFilteredSortedRows();
    renderStats(list);

    $("tradeCount").textContent =
      list.length === state.rows.length
        ? `(${list.length})`
        : `(${list.length} of ${state.rows.length})`;

    const tb = $("tb");
    const mobileList = $("mobileList");
    tb.innerHTML = "";
    mobileList.innerHTML = "";

    list.forEach((r, i) => {
      const pnlNum = Number(r.pnl) || 0;
      const pnlText = `${pnlNum > 0 ? "+" : ""}${pnlNum} USD`;
      const pnlCls = pnlNum >= 0 ? "g" : "r";
      const sideCls = r.side === "Buy" ? "buy" : "sell";
      const timeText = when(r);

      // Desktop table row
      const tr = document.createElement("tr");
      const cells = [
        i + 1,
        r.side,
        r.entry,
        r.exit,
        r.pts ?? "",
        r.lot,
        pnlText,
        r.strat || "",
        r.status || "",
        timeText,
        r.by || ""
      ];
      cells.forEach((c, idx) => {
        const td = document.createElement("td");
        if (idx === 1) {
          td.innerHTML = `<span class="badge ${sideCls}">${esc(c)}</span>`;
        } else {
          td.textContent = c ?? "";
          if (idx === 6) td.className = pnlCls;
        }
        tr.appendChild(td);
      });
      const actionTd = document.createElement("td");
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "sm";
      editBtn.textContent = "Edit";
      editBtn.onclick = () => startEdit(r);
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "sm danger";
      delBtn.style.marginLeft = "6px";
      delBtn.textContent = "Delete";
      delBtn.onclick = () => handleDeleteClick(delBtn, r);
      actionTd.append(editBtn, delBtn);
      tr.appendChild(actionTd);
      tb.appendChild(tr);

      // Mobile card
      const card = document.createElement("article");
      card.className = "tcard";
      card.innerHTML = `
        <div class="tcard-top">
          <div class="tcard-left">
            <span class="badge neutral">#${i + 1}</span>
            <span class="badge ${sideCls}">${esc(r.side)}</span>
            ${r.status ? `<span class="badge neutral">${esc(r.status)}</span>` : ""}
          </div>
          <div class="tcard-pnl ${pnlCls}">${esc(pnlText)}</div>
        </div>
        <div class="tcard-grid">
          <div class="tcard-kv"><span>Entry → Exit</span><b>${esc(r.entry)} → ${esc(r.exit)}</b></div>
          <div class="tcard-kv"><span>SL / Pts &amp; Lot</span><b>${esc(r.pts ?? "–")} pts · ${esc(r.lot)} lot</b></div>
          <div class="tcard-kv"><span>Strategy</span><b>${esc(r.strat || "–")}</b></div>
          <div class="tcard-kv"><span>Date &amp; Time</span><b>${esc(timeText || "–")}</b></div>
        </div>
        <div class="tcard-foot">
          <span>By: <b>${esc(r.by || "Anonymous")}</b></span>
          <div class="tcard-actions"></div>
        </div>
      `;
      const mActions = card.querySelector(".tcard-actions");
      const mEdit = document.createElement("button");
      mEdit.type = "button";
      mEdit.className = "sm";
      mEdit.textContent = "Edit";
      mEdit.onclick = () => startEdit(r);
      const mDel = document.createElement("button");
      mDel.type = "button";
      mDel.className = "sm danger";
      mDel.textContent = "Delete";
      mDel.onclick = () => handleDeleteClick(mDel, r);
      mActions.append(mEdit, mDel);
      mobileList.appendChild(card);
    });

    if (!state.loading && state.syncState !== "error") {
      if (state.rows.length === 0) {
        $("lm").textContent = "No trades yet. Add the first one above.";
      } else if (list.length === 0) {
        $("lm").textContent = "No trades match the active filters.";
      } else {
        $("lm").textContent = "";
      }
    }
    $("ex").hidden = !list.length;
  }

  function startEdit(r) {
    state.editId = r.id;
    state.manualPts = r.pts !== null && r.pts !== "" && r.pts !== undefined;
    $("f").hidden = false;
    $("toggleFormBtn").textContent = "Hide";
    $("toggleFormBtn").setAttribute("aria-expanded", "true");
    $("ft").textContent = "Edit trade";
    $("sv").textContent = "Update trade";
    $("cx").hidden = false;

    const map = {
      side: r.side,
      entry: r.entry,
      exit: r.exit,
      pts: r.pts,
      lot: r.lot,
      pnl: r.pnl,
      strat: r.strat,
      status: r.status,
      d1: r.d1,
      t1: r.t1,
      d2: r.d2,
      t2: r.t2,
      by: r.by
    };
    Object.keys(map).forEach((k) => {
      $(k).value = map[k] ?? "";
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    state.editId = null;
    state.manualPts = false;
    $("f").reset();
    $("ft").textContent = "Add a trade";
    $("sv").textContent = "Save trade";
    $("cx").hidden = true;
    $("by").value = state.traderName;
    fillNow(true);
  }

  async function saveTrade(tradeInput) {
    if (!state.scriptUrl) {
      const local = loadLocalTrades();
      if (state.editId) {
        const idx = local.findIndex((x) => x.id === state.editId);
        if (idx === -1) throw new Error("Trade not found.");
        local[idx] = { ...local[idx], ...tradeInput, id: state.editId };
      } else {
        local.push({
          ...tradeInput,
          id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          createdAt: Date.now()
        });
      }
      saveLocalTrades(local);
      state.rows = local;
      render();
      return;
    }

    if (state.editId) {
      const res = await apiPost(state.scriptUrl, {
        action: "update",
        trade: { ...tradeInput, id: state.editId }
      });
      const idx = state.rows.findIndex((x) => x.id === state.editId);
      if (idx !== -1) state.rows[idx] = res.trade;
      else state.rows.push(res.trade);
    } else {
      const newTrade = {
        ...tradeInput,
        id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        createdAt: Date.now()
      };
      const res = await apiPost(state.scriptUrl, { action: "create", trade: newTrade });
      state.rows.push(res.trade);
    }
    render();
  }

  async function deleteTrade(id) {
    if (!state.scriptUrl) {
      const local = loadLocalTrades().filter((x) => x.id !== id);
      saveLocalTrades(local);
      state.rows = local;
      render();
      msg("Trade deleted.", "ok");
      return;
    }

    await apiPost(state.scriptUrl, { action: "delete", id });
    state.rows = state.rows.filter((x) => x.id !== id);
    render();
    msg("Trade deleted from Google Sheet.", "ok");
  }

  function exportCsv() {
    const list = getFilteredSortedRows();
    const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const header = [
      "Sr No.",
      "Buy/Sell",
      "Entry Point",
      "Exit Point",
      "StopLoss",
      "LotSize",
      "Net P&L (USD)",
      "Strategy",
      "Status",
      "DateTime",
      "Entered By"
    ];
    const rows = list.map((r, i) =>
      [i + 1, r.side, r.entry, r.exit, r.pts, r.lot, r.pnl, r.strat, r.status, when(r), r.by || ""].map(q).join(",")
    );
    const csv = [header.map(q).join(",")].concat(rows).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    downloadBlob(blob, "trades.csv");
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function updateTraderName(name) {
    state.traderName = name.trim();
    localStorage.setItem(STORAGE_KEYS.traderName, state.traderName);
    $("whoName").textContent = state.traderName || "Set Name";
    if (!$("by").value || !state.editId) {
      $("by").value = state.traderName;
    }
  }

  function openSettings() {
    $("setTraderName").value = state.traderName;
    $("setScriptUrl").value = state.scriptUrl;
    settingsMsg("", "");
    $("settingsModal").showModal();
  }

  function bindEvents() {
    ["side", "entry", "exit"].forEach((id) => $(id).addEventListener("input", autoCalcPts));
    $("pts").addEventListener("input", () => {
      state.manualPts = $("pts").value !== "";
    });

    $("nowBtn").onclick = () => fillNow(true);
    $("cx").onclick = resetForm;
    $("refreshBtn").onclick = refreshTrades;
    $("themeBtn").onclick = cycleTheme;
    $("settingsBtn").onclick = openSettings;
    $("syncPill").onclick = openSettings;
    $("openSetupBtn").onclick = openSettings;
    $("closeSettingsBtn").onclick = () => $("settingsModal").close();

    $("whoBtn").onclick = () => {
      const entered = window.prompt("Enter your name (shown in the 'By' column):", state.traderName);
      if (entered !== null) updateTraderName(entered);
    };

    $("toggleFormBtn").onclick = () => {
      const isHidden = $("f").hidden;
      $("f").hidden = !isHidden;
      $("toggleFormBtn").textContent = isHidden ? "Hide" : "Show";
      $("toggleFormBtn").setAttribute("aria-expanded", String(isHidden));
    };

    ["qSearch", "qSide", "qStatus", "qBy"].forEach((id) => {
      $(id).addEventListener("input", render);
      $(id).addEventListener("change", render);
    });

    $("ex").onclick = exportCsv;

    $("f").addEventListener("submit", async (e) => {
      e.preventDefault();
      const byVal = $("by").value.trim() || state.traderName;
      if (byVal && !state.traderName) updateTraderName(byVal);

      const tradeInput = {
        side: $("side").value,
        entry: num($("entry").value),
        exit: num($("exit").value),
        pts: num($("pts").value),
        lot: num($("lot").value),
        pnl: num($("pnl").value),
        strat: $("strat").value.trim(),
        status: $("status").value,
        d1: $("d1").value,
        t1: $("t1").value,
        d2: $("d2").value,
        t2: $("t2").value,
        by: byVal
      };

      const saveBtn = $("sv");
      saveBtn.disabled = true;
      saveBtn.textContent = state.editId ? "Updating…" : "Saving…";
      msg("", "");

      try {
        const wasEdit = Boolean(state.editId);
        await saveTrade(tradeInput);
        msg(
          wasEdit
            ? state.scriptUrl
              ? "Trade updated in Google Sheet."
              : "Trade updated locally."
            : state.scriptUrl
            ? "Trade saved to Google Sheet."
            : "Trade saved locally.",
          "ok"
        );
        resetForm();
      } catch (err) {
        msg("Could not save: " + err.message, "err");
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = state.editId ? "Update trade" : "Save trade";
      }
    });

    $("saveSettingsBtn").onclick = async () => {
      updateTraderName($("setTraderName").value);
      const url = $("setScriptUrl").value.trim();
      state.scriptUrl = url;
      if (url) {
        localStorage.setItem(STORAGE_KEYS.scriptUrl, url);
      } else {
        localStorage.setItem(STORAGE_KEYS.scriptUrl, "__LOCAL__");
      }
      settingsMsg(url ? "Saved. Connecting to Google Sheet…" : "Saved in Local Mode.", "ok");
      await refreshTrades();
      if (state.syncState === "online" || !url) {
        $("settingsModal").close();
      }
    };

    $("testScriptBtn").onclick = async () => {
      const url = $("setScriptUrl").value.trim();
      if (!url) {
        settingsMsg("Paste your Google Apps Script Web App URL first.", "err");
        return;
      }
      settingsMsg("Testing connection…", "");
      try {
        const sep = url.includes("?") ? "&" : "?";
        const res = await fetch(`${url}${sep}action=ping&_t=${Date.now()}`, { redirect: "follow" });
        const data = await res.json();
        if (!data || !data.ok) throw new Error((data && data.error) || "Invalid response");
        settingsMsg(`Connected! Sheet "${data.sheet}" has ${data.count} trade(s).`, "ok");
      } catch (err) {
        settingsMsg("Connection failed: " + err.message, "err");
      }
    };

    $("useLocalBtn").onclick = () => {
      $("setScriptUrl").value = "";
      state.scriptUrl = "";
      localStorage.setItem(STORAGE_KEYS.scriptUrl, "__LOCAL__");
      settingsMsg("Switched to Local Mode.", "ok");
      refreshTrades();
    };

    $("syncLocalToSheetBtn").onclick = async () => {
      const url = $("setScriptUrl").value.trim() || state.scriptUrl;
      if (!url) {
        settingsMsg("Enter and save a Google Apps Script URL first.", "err");
        return;
      }
      const local = loadLocalTrades();
      if (!local.length) {
        settingsMsg("No local trades found on this device.", "err");
        return;
      }
      settingsMsg(`Uploading ${local.length} local trade(s)…`, "");
      try {
        const res = await apiPost(url, { action: "bulkImport", trades: local });
        state.scriptUrl = url;
        localStorage.setItem(STORAGE_KEYS.scriptUrl, url);
        state.rows = res.trades || state.rows;
        setSyncStatus("online", "Google Sheet");
        render();
        settingsMsg(`Uploaded ${res.added} new trade(s) to Google Sheet.`, "ok");
      } catch (err) {
        settingsMsg("Upload failed: " + err.message, "err");
      }
    };

    $("exportJsonBtn").onclick = () => {
      const blob = new Blob([JSON.stringify(state.rows, null, 2)], { type: "application/json" });
      downloadBlob(blob, "trades-backup.json");
    };

    $("importJsonInput").onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const items = JSON.parse(text);
        if (!Array.isArray(items)) throw new Error("JSON must be an array of trades.");
        if (state.scriptUrl) {
          const res = await apiPost(state.scriptUrl, { action: "bulkImport", trades: items });
          state.rows = res.trades || state.rows;
          settingsMsg(`Imported ${res.added} trade(s) into Google Sheet.`, "ok");
        } else {
          const existing = loadLocalTrades();
          const ids = new Set(existing.map((x) => x.id));
          let added = 0;
          items.forEach((item) => {
            const id = item.id || "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            if (!ids.has(id)) {
              existing.push({ ...item, id, createdAt: item.createdAt || Date.now() });
              ids.add(id);
              added++;
            }
          });
          saveLocalTrades(existing);
          state.rows = existing;
          settingsMsg(`Imported ${added} trade(s) locally.`, "ok");
        }
        render();
      } catch (err) {
        settingsMsg("Import failed: " + err.message, "err");
      } finally {
        e.target.value = "";
      }
    };

    // PWA install prompt
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (!localStorage.getItem(STORAGE_KEYS.installDismissed)) {
        $("installBanner").hidden = false;
      }
    });

    $("installBtn").onclick = async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      $("installBanner").hidden = true;
    };

    $("dismissInstallBtn").onclick = () => {
      localStorage.setItem(STORAGE_KEYS.installDismissed, "1");
      $("installBanner").hidden = true;
    };

    document.addEventListener("visibilitychange", () => {
      if (
        document.visibilityState === "visible" &&
        state.scriptUrl &&
        !state.loading &&
        !state.editId &&
        !$("settingsModal").open
      ) {
        refreshTrades();
      }
    });
  }

  function initServiceWorker() {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  function init() {
    if (config.appTitle) {
      document.title = config.appTitle;
      $("appTitle").textContent = "📈 " + config.appTitle;
    }

    applyTheme(localStorage.getItem(STORAGE_KEYS.theme) || "auto");
    state.scriptUrl = getStoredUrl();
    updateTraderName(localStorage.getItem(STORAGE_KEYS.traderName) || "");
    fillNow(false);
    bindEvents();
    initServiceWorker();
    refreshTrades();
  }

  init();
})();
