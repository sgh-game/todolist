(() => {
  const KEY = "todos.v1";
  const MONITOR_KEY = "todos.monitor";
  const QUOTA_BYTES = 5 * 1024 * 1024;

  const els = {
    toggle: document.querySelector("#monitor-checkbox"),
    status: document.querySelector("#m-status"),
    statusText: document.querySelector("#m-status-text"),
    key: document.querySelector("#m-key"),
    tasks: document.querySelector("#m-tasks"),
    size: document.querySelector("#m-size"),
    quota: document.querySelector("#m-quota"),
    bar: document.querySelector("#m-bar"),
    last: document.querySelector("#m-last"),
    writes: document.querySelector("#m-writes"),
    log: document.querySelector("#m-log"),
    raw: document.querySelector("#m-raw"),
    copy: document.querySelector("#m-copy"),
    exportBtn: document.querySelector("#m-export"),
    clear: document.querySelector("#m-clear"),
  };

  const REASONS = {
    add: "add task",
    edit: "edit task",
    toggle: "toggle done",
    delete: "delete task",
    import: "import tasks",
    save: "save",
    clear: "clear all",
  };

  const log = [];
  let sessionWrites = 0;
  let lastWriteAt = null;
  let lastError = "";
  let prevBytes = null;
  let probe = "ok";

  try {
    localStorage.setItem("__monitor_probe__", "1");
    localStorage.removeItem("__monitor_probe__");
  } catch {
    probe = "blocked";
  }

  for (const button of [els.copy, els.exportBtn, els.clear]) {
    button.dataset.label = button.textContent;
  }

  const formatBytes = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const clock = (date) =>
    date.toLocaleTimeString(undefined, { hour12: false });

  const timeAgo = (timestamp) => {
    const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
    if (seconds < 5) return "just now";
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.round(hours / 24)}d ago`;
  };

  function snapshot() {
    let raw = "";
    let readError = "";
    try {
      raw = localStorage.getItem(KEY) ?? "";
    } catch (err) {
      readError = err?.name || "ReadError";
    }

    let parsed = null;
    let corrupt = false;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        corrupt = true;
      }
    }

    const list = Array.isArray(parsed) ? parsed : [];
    return {
      raw,
      readError,
      corrupt,
      shapeOk: !raw || corrupt || Array.isArray(parsed),
      count: list.length,
      done: list.filter((task) => task && task.done).length,
      bytes: raw.length * 2,
    };
  }

  function pretty(raw) {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }

  function renderLog() {
    if (!log.length) {
      const empty = document.createElement("li");
      empty.className = "log-empty";
      empty.textContent = "No writes this session.";
      els.log.replaceChildren(empty);
      return;
    }

    els.log.replaceChildren(
      ...log.map((entry) => {
        const row = document.createElement("li");

        const time = document.createElement("span");
        time.className = "log-time";
        time.textContent = entry.time;
        time.title = entry.at.toLocaleString();

        const what = document.createElement("span");
        what.className = "log-what";
        what.textContent = entry.reason;

        const delta = document.createElement("span");
        delta.className = "log-delta";
        if (entry.delta === null) {
          delta.textContent = "—";
        } else if (entry.delta === 0) {
          delta.textContent = "±0 B";
        } else {
          const sign = entry.delta > 0 ? "+" : "−";
          delta.textContent = `${sign}${formatBytes(Math.abs(entry.delta))}`;
        }

        row.append(time, what, delta);
        return row;
      })
    );
  }

  function render() {
    const snap = snapshot();

    let tone = "ok";
    let text = "Healthy · local";
    if (probe === "blocked" || snap.readError) {
      tone = "bad";
      text = "Storage unavailable";
    } else if (lastError) {
      tone = "bad";
      text = `Write failed · ${lastError}`;
    } else if (snap.corrupt) {
      tone = "warn";
      text = "Unreadable data";
    } else if (!snap.shapeOk) {
      tone = "warn";
      text = "Unexpected shape";
    } else if (!snap.raw) {
      tone = "idle";
      text = "No data yet";
    }
    els.status.dataset.tone = tone;
    els.statusText.textContent = text;

    els.key.textContent = KEY;
    els.tasks.textContent = !snap.shapeOk
      ? "—"
      : snap.count
        ? `${snap.count} · ${snap.count - snap.done} open, ${snap.done} done`
        : "0";
    els.size.textContent = formatBytes(snap.bytes);

    const percent = (snap.bytes / QUOTA_BYTES) * 100;
    els.quota.textContent =
      percent === 0
        ? "0% of ~5 MB"
        : percent < 0.01
          ? "<0.01% of ~5 MB"
          : `${percent.toFixed(2)}% of ~5 MB`;
    els.bar.style.width = `${Math.min(100, Math.max(snap.bytes ? 0.5 : 0, percent))}%`;
    els.bar.dataset.level = percent > 90 ? "high" : percent > 70 ? "mid" : "low";

    els.last.textContent = lastWriteAt
      ? `${timeAgo(lastWriteAt)} · ${clock(new Date(lastWriteAt))}`
      : "—";
    els.writes.textContent = String(sessionWrites);

    let shown = snap.raw ? pretty(snap.raw) : "";
    if (shown.length > 4000) shown = `${shown.slice(0, 4000)}\n…`;
    els.raw.textContent = shown || "Nothing stored.";

    els.copy.disabled = !snap.raw;
    els.exportBtn.disabled = !snap.raw;
    els.clear.disabled = !snap.raw;

    renderLog();
  }

  function pushLog(reason, delta, at = Date.now()) {
    log.unshift({
      time: clock(new Date(at)),
      reason,
      delta,
      at,
    });
    if (log.length > 8) log.pop();
  }

  window.addEventListener("todos:saved", (event) => {
    const detail = event.detail || {};
    const snap = snapshot();
    const delta = prevBytes === null ? null : snap.bytes - prevBytes;
    prevBytes = snap.bytes;

    sessionWrites += 1;
    lastWriteAt = Date.now();
    lastError = detail.ok ? "" : detail.error || "StorageError";

    pushLog(REASONS[detail.reason] || detail.reason || "save", delta, lastWriteAt);
    render();
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== KEY && event.key !== null) return;
    const snap = snapshot();
    const delta = prevBytes === null ? null : snap.bytes - prevBytes;
    prevBytes = snap.bytes;
    lastWriteAt = Date.now();
    pushLog("another tab", delta, lastWriteAt);
    render();
  });

  els.copy.addEventListener("click", async () => {
    const raw = snapshot().raw;
    if (!raw) return;
    try {
      await navigator.clipboard.writeText(raw);
    } catch {
      const area = document.createElement("textarea");
      area.value = raw;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    els.copy.textContent = "Copied";
    setTimeout(() => {
      els.copy.textContent = els.copy.dataset.label;
    }, 1200);
  });

  els.exportBtn.addEventListener("click", () => {
    const raw = snapshot().raw;
    if (!raw) return;
    const blob = new Blob([raw], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `todos-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  els.clear.addEventListener("click", () => {
    if (!confirm("Delete all tasks from this browser? This cannot be undone.")) {
      return;
    }
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing to clear if storage is unavailable.
    }
    prevBytes = 0;
    lastWriteAt = Date.now();
    lastError = "";
    pushLog(REASONS.clear, null, lastWriteAt);
    window.dispatchEvent(new CustomEvent("todos:reload"));
    render();
  });

  els.toggle.addEventListener("change", () => {
    const open = els.toggle.checked;
    document.documentElement.classList.toggle("monitor-open", open);
    try {
      localStorage.setItem(MONITOR_KEY, open ? "open" : "closed");
    } catch {
      // The panel still opens for this visit.
    }
  });

  els.toggle.checked = document.documentElement.classList.contains("monitor-open");

  window.addEventListener("focus", render);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) render();
  });

  setInterval(() => {
    if (!lastWriteAt) return;
    els.last.textContent = `${timeAgo(lastWriteAt)} · ${clock(new Date(lastWriteAt))}`;
  }, 15000);

  prevBytes = snapshot().bytes;
  render();
})();
