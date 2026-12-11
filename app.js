const STORAGE_KEY = "todos.v1";
const THEME_KEY = "todos.theme";
const RING_RADIUS = 13;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const SUBTASK_DROP_DEADBAND = 10;
const PRIORITY_LABELS = { 1: "Low", 2: "Medium", 3: "High" };
const WORKSPACE_LABELS = { personal: "Personal", work: "Work" };

const els = {
  form: document.querySelector("#add-form"),
  input: document.querySelector("#new-task"),
  list: document.querySelector("#task-list"),
  template: document.querySelector("#task-template"),
  empty: document.querySelector("#empty"),
  count: document.querySelector("#count"),
  filters: document.querySelector(".filters"),
  workspaceFilter: document.querySelector("#workspace-filter"),
  sort: document.querySelector("#sort-select"),
  sortDir: document.querySelector("#sort-direction"),
  settings: document.querySelector("#settings"),
  settingsToggle: document.querySelector("#settings-toggle"),
  settingsMenu: document.querySelector("#settings-menu"),
  monitorCheckbox: document.querySelector("#monitor-checkbox"),
  date: document.querySelector("#date"),
  themeToggle: document.querySelector("#theme-toggle"),
  themeColor: document.querySelector("#theme-color"),
  importBtn: document.querySelector("#import-btn"),
  importFile: document.querySelector("#import-file"),
  exportBtn: document.querySelector("#export-btn"),
  toast: document.querySelector("#toast"),
  editor: document.querySelector("#editor"),
  editorForm: document.querySelector("#editor-form"),
  editorClose: document.querySelector("#editor-close"),
  editorCancel: document.querySelector("#editor-cancel"),
  editorDelete: document.querySelector("#editor-delete"),
  editText: document.querySelector("#edit-text"),
  editCreated: document.querySelector("#edit-created"),
  editNote: document.querySelector("#edit-note"),
  noteCount: document.querySelector("#note-count"),
  editDue: document.querySelector("#edit-due"),
  clearDue: document.querySelector("#clear-due"),
  subtaskList: document.querySelector("#subtask-list"),
  subtaskInput: document.querySelector("#subtask-input"),
  subtaskAddBtn: document.querySelector("#subtask-add-btn"),
};

const EMPTY_COPY = {
  all: "Nothing here yet. Add your first task above.",
  active: "No open tasks. Nicely done.",
  done: "Nothing finished yet.",
  ended: "No tasks have run out of time. All clear.",
};

let tasks = loadTasks();
let filter = "all";
let workspaceFilter = "all";
let sort = "importance";
let sortDir = "desc";
let editingId = null;
let toastTimer = null;
let endedSignature = "";

function makeId() {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function toTime(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  const time = typeof value === "number" ? value : new Date(value).getTime();
  return Number.isFinite(time) && time > 0 ? time : fallback;
}

function normalizeTask(task) {
  if (!task || typeof task.text !== "string" || !task.text.trim()) return null;

  const priority = Math.round(Number(task.priority));
  const subtasks = Array.isArray(task.subtasks)
    ? task.subtasks
        .filter((subtask) => subtask && typeof subtask.text === "string")
        .map((subtask) => ({
          id: typeof subtask.id === "string" && subtask.id ? subtask.id : makeId(),
          text: subtask.text.trim(),
          done: Boolean(subtask.done),
        }))
        .filter((subtask) => subtask.text)
    : [];

  return {
    id: typeof task.id === "string" && task.id ? task.id : makeId(),
    text: task.text.trim(),
    done: Boolean(task.done),
    createdAt: toTime(task.createdAt, Date.now()),
    dueAt: toTime(task.dueAt, null),
    note: typeof task.note === "string" ? task.note.slice(0, 256) : "",
    priority: priority >= 1 && priority <= 3 ? priority : 1,
    workspace: task.workspace === "work" ? "work" : "personal",
    subtasks,
  };
}

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.map(normalizeTask).filter(Boolean);
  } catch {
    return [];
  }
}

function saveTasks(reason = "save") {
  const raw = JSON.stringify(tasks);
  let ok = true;
  let error = "";
  try {
    localStorage.setItem(STORAGE_KEY, raw);
  } catch (err) {
    // Storage can be unavailable (private mode); the list still works for this visit.
    ok = false;
    error = err?.name || "StorageError";
  }
  window.dispatchEvent(
    new CustomEvent("todos:saved", { detail: { reason, ok, error, raw } })
  );
}

function formatDateTime(timestamp) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp));
}

function formatDate(timestamp) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(timestamp));
}

function formatDue(dueAt, now = Date.now()) {
  const diff = dueAt - now;
  const absolute = Math.abs(diff);
  const minutes = Math.floor(absolute / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  let span;
  if (absolute < 60000) span = "<1m";
  else if (minutes < 60) span = `${minutes}m`;
  else if (hours < 24) span = minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
  else if (days < 7) span = hours % 24 ? `${days}d ${hours % 24}h` : `${days}d`;
  else span = `${days}d`;

  if (diff < 0) return absolute < 60000 ? "Overdue" : `${span} overdue`;
  if (absolute < 60000) return "in <1m";
  return `in ${span}`;
}

function toLocalInput(timestamp) {
  const date = new Date(timestamp);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function compareImportance(a, b) {
  return b.priority - a.priority;
}

function compareCreated(a, b) {
  return b.createdAt - a.createdAt;
}

function compareEnd(a, b) {
  const aDue = a.dueAt;
  const bDue = b.dueAt;
  if (aDue === null && bDue === null) return 0;
  if (aDue === null) return 1;
  if (bDue === null) return -1;
  return aDue - bDue;
}

function primaryCompare(a, b) {
  const direction = sortDir === "asc" ? 1 : -1;

  if (sort === "created") return direction * (a.createdAt - b.createdAt);

  if (sort === "due") {
    const aDue = a.dueAt;
    const bDue = b.dueAt;
    if (aDue === null && bDue === null) return 0;
    if (aDue === null) return 1;
    if (bDue === null) return -1;
    return sortDir === "asc" ? bDue - aDue : aDue - bDue;
  }

  return direction * (a.priority - b.priority);
}

function sortedTasks(list) {
  return [...list].sort((a, b) => {
    const byDone = Number(a.done) - Number(b.done);
    if (byDone) return byDone;

    const primary = primaryCompare(a, b);
    if (primary) return primary;

    if (sort === "created") return compareImportance(a, b) || compareEnd(a, b);
    if (sort === "due") return compareImportance(a, b) || compareCreated(a, b);
    return compareCreated(a, b) || compareEnd(a, b);
  });
}

function visibleTasks() {
  let list = tasks;
  if (workspaceFilter !== "all") {
    list = list.filter((task) => task.workspace === workspaceFilter);
  }
  if (filter === "active") list = list.filter((task) => !task.done);
  if (filter === "done") list = list.filter((task) => task.done);
  if (filter === "ended") {
    const now = Date.now();
    list = list.filter((task) => !task.done && task.dueAt !== null && task.dueAt <= now);
  }
  return sortedTasks(list);
}

function updateSortDir() {
  els.sortDir.dataset.direction = sortDir;
  els.sortDir.setAttribute(
    "aria-label",
    sortDir === "desc" ? "Sort decreasing" : "Sort increasing"
  );
  els.sortDir.title = sortDir === "desc" ? "Decreasing" : "Increasing";
}

function buildRow(task) {
  const row = els.template.content.firstElementChild.cloneNode(true);
  row.dataset.id = task.id;
  row.classList.toggle("is-done", task.done);

  const toggle = row.querySelector(".task-toggle");
  toggle.checked = task.done;
  toggle.setAttribute(
    "aria-label",
    task.done ? `Mark "${task.text}" as not done` : `Mark "${task.text}" as done`
  );

  const open = row.querySelector(".task-open");
  open.setAttribute("aria-label", `Edit "${task.text}"`);
  row.querySelector(".task-text").textContent = task.text;

  const priority = row.querySelector(".task-priority");
  priority.dataset.level = String(task.priority);
  priority.setAttribute("aria-label", `${PRIORITY_LABELS[task.priority]} importance`);
  priority.title = `${PRIORITY_LABELS[task.priority]} importance`;

  const workspace = row.querySelector(".task-workspace");
  workspace.dataset.workspace = task.workspace;
  workspace.textContent = WORKSPACE_LABELS[task.workspace];

  const created = row.querySelector(".task-created");
  created.dateTime = new Date(task.createdAt).toISOString();
  created.textContent = formatDate(task.createdAt);
  created.title = `Created ${formatDateTime(task.createdAt)}`;

  if (task.dueAt && !task.done) {
    const due = row.querySelector(".task-due");
    const label = row.querySelector(".timer-label");
    due.hidden = false;
    due.dataset.due = String(task.dueAt);
    due.classList.toggle("is-overdue", task.dueAt < Date.now());
    due.title = `Due ${formatDateTime(task.dueAt)}`;
    label.textContent = formatDue(task.dueAt);
  }

  if (task.subtasks.length) {
    const progress = row.querySelector(".task-progress");
    const done = task.subtasks.filter((subtask) => subtask.done).length;
    const percent = Math.round((done / task.subtasks.length) * 100);
    const fill = progress.querySelector(".ring-fill");

    progress.hidden = false;
    progress.title = `${done} of ${task.subtasks.length} sub-tasks done`;
    progress.setAttribute(
      "aria-label",
      `${percent}% complete, ${done} of ${task.subtasks.length} sub-tasks done`
    );
    fill.style.strokeDasharray = String(RING_LENGTH);
    fill.style.strokeDashoffset = String(RING_LENGTH * (1 - percent / 100));
    progress.querySelector("text").textContent = `${percent}%`;
  }

  return row;
}

function render() {
  const visible = visibleTasks();
  els.list.replaceChildren(...visible.map(buildRow));

  els.empty.hidden = visible.length > 0;
  els.empty.textContent =
    workspaceFilter === "all"
      ? EMPTY_COPY[filter]
      : `No ${WORKSPACE_LABELS[workspaceFilter].toLowerCase()} tasks here.`;

  const scoped =
    workspaceFilter === "all"
      ? tasks
      : tasks.filter((task) => task.workspace === workspaceFilter);
  const doneCount = scoped.filter((task) => task.done).length;
  els.count.textContent =
    scoped.length === 0 ? "" : `${doneCount} of ${scoped.length} done`;

  for (const button of els.filters.querySelectorAll("button")) {
    const active = button.dataset.filter === filter;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  endedSignature = endedIds();
}

function endedIds() {
  const now = Date.now();
  return tasks
    .filter((task) => !task.done && task.dueAt !== null && task.dueAt <= now)
    .map((task) => task.id)
    .sort()
    .join("|");
}

function tickTimers() {
  const now = Date.now();
  for (const due of els.list.querySelectorAll(".task-due[data-due]")) {
    const dueAt = Number(due.dataset.due);
    const label = due.querySelector(".timer-label");
    const next = formatDue(dueAt, now);
    if (label.textContent !== next) label.textContent = next;
    due.classList.toggle("is-overdue", dueAt < now);
  }
  if (filter === "ended" && endedIds() !== endedSignature) render();
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("is-visible"), 2600);
}

/* ---------- Theme ---------- */

function setTheme(theme, persist = true) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  els.themeToggle.setAttribute("aria-pressed", String(dark));
  els.themeToggle.setAttribute(
    "aria-label",
    dark ? "Switch to light theme" : "Switch to dark theme"
  );
  els.themeToggle.title = dark ? "Switch to light theme" : "Switch to dark theme";
  if (els.themeColor) els.themeColor.content = dark ? "#151412" : "#f7f3e9";
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch {
      // Theme still applies for this visit.
    }
  }
}

/* ---------- Editor ---------- */

function buildSubtaskRow(subtask) {
  const row = document.createElement("li");
  row.className = "subtask-edit";
  row.dataset.id = subtask.id || makeId();

  const check = document.createElement("input");
  check.type = "checkbox";
  check.className = "subtask-check";
  check.checked = Boolean(subtask.done);
  check.setAttribute("aria-label", "Mark sub-task done");

  const input = document.createElement("input");
  input.type = "text";
  input.className = "subtask-text";
  input.maxLength = 120;
  input.dir = "auto";
  input.value = subtask.text;
  input.placeholder = "Sub-task";
  input.setAttribute("aria-label", "Sub-task name");

  const handle = document.createElement("span");
  handle.className = "subtask-handle";
  handle.draggable = true;
  handle.setAttribute("aria-hidden", "true");
  handle.innerHTML =
    '<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true" fill="currentColor"><circle cx="3" cy="4" r="1.1"/><circle cx="7" cy="4" r="1.1"/><circle cx="3" cy="8" r="1.1"/><circle cx="7" cy="8" r="1.1"/><circle cx="3" cy="12" r="1.1"/><circle cx="7" cy="12" r="1.1"/></svg>';

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "icon-btn subtask-remove";
  remove.setAttribute("aria-label", "Remove sub-task");
  remove.innerHTML =
    '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l8 8M14 6l-8 8"/></svg>';

  row.append(handle, check, input, remove);
  return row;
}

function updateClearDue() {
  els.clearDue.hidden = !els.editDue.value;
}

function updateNoteCount() {
  const count = els.editNote.value.length;
  els.noteCount.textContent = `${count}/256`;
}

function openEditor(id) {
  const task = tasks.find((item) => item.id === id);
  if (!task) return;

  editingId = id;
  els.editText.value = task.text;
  els.editNote.value = task.note || "";
  updateNoteCount();
  els.editDue.value = task.dueAt ? toLocalInput(task.dueAt) : "";
  els.editCreated.textContent = `Created ${formatDateTime(task.createdAt)}`;

  for (const radio of els.editorForm.querySelectorAll('input[name="priority"]')) {
    radio.checked = Number(radio.value) === task.priority;
  }

  for (const radio of els.editorForm.querySelectorAll('input[name="workspace"]')) {
    radio.checked = radio.value === task.workspace;
  }

  els.subtaskList.replaceChildren(...task.subtasks.map(buildSubtaskRow));
  els.subtaskInput.value = "";
  updateClearDue();

  if (!els.editor.open) els.editor.showModal();
  els.editText.focus();
  els.editText.setSelectionRange(task.text.length, task.text.length);
}

function closeEditor() {
  editingId = null;
  if (els.editor.open) els.editor.close();
}

function addSubtask() {
  const text = els.subtaskInput.value.trim();
  if (!text) {
    els.subtaskInput.focus();
    return;
  }
  els.subtaskList.append(buildSubtaskRow({ text, done: false }));
  els.subtaskInput.value = "";
  els.subtaskInput.focus();
}

/* Sub-task drag reordering */

let draggedSubtask = null;
let subtaskShadow = null;
let dragPoint = null;

function makeSubtaskShadow(row) {
  const shadow = document.createElement("li");
  shadow.className = "subtask-shadow";
  shadow.setAttribute("aria-hidden", "true");

  const text = document.createElement("span");
  text.className = "subtask-shadow-text";
  text.dir = "auto";
  text.textContent = row.querySelector(".subtask-text").value.trim() || "Sub-task";

  shadow.append(text);

  // Run the entrance with the Web Animations API so re-inserting the shadow
  // while it moves does not restart a CSS animation.
  shadow.animate?.(
    [
      { opacity: 0, transform: "scaleY(0.7)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 160, easing: "ease-out" }
  );

  return shadow;
}

function clearSubtaskDrag() {
  draggedSubtask?.classList.remove("is-dragging");
  subtaskShadow?.remove();
  draggedSubtask = null;
  subtaskShadow = null;
  dragPoint = null;
}

function commitSubtaskDrag() {
  if (draggedSubtask && subtaskShadow?.parentNode === els.subtaskList) {
    els.subtaskList.insertBefore(draggedSubtask, subtaskShadow);
  }
  clearSubtaskDrag();
}

function dragPointInList() {
  if (!dragPoint) return false;
  const rect = els.subtaskList.getBoundingClientRect();
  return (
    dragPoint.x >= rect.left &&
    dragPoint.x <= rect.right &&
    dragPoint.y >= rect.top &&
    dragPoint.y <= rect.bottom
  );
}

function moveSubtaskShadow(clientY) {
  if (!subtaskShadow) return;

  const before = subtaskShadow.getBoundingClientRect();
  const style = getComputedStyle(subtaskShadow);
  const shift =
    subtaskShadow.offsetHeight +
    (parseFloat(style.marginTop) || 0) +
    (parseFloat(style.marginBottom) || 0);

  const rows = [...els.subtaskList.querySelectorAll(".subtask-edit")].filter(
    (row) => row !== draggedSubtask
  );

  // Midpoints as if the shadow took no space, so the shadow's own slot cannot
  // feed back into the decision.
  const mids = rows.map((row) => {
    const rect = row.getBoundingClientRect();
    const shifted =
      subtaskShadow.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING;
    return rect.top - (shifted ? shift : 0) + rect.height / 2;
  });
  const current = rows.filter(
    (row) => row.compareDocumentPosition(subtaskShadow) & Node.DOCUMENT_POSITION_FOLLOWING
  ).length;

  let slot = mids.filter((mid) => mid < clientY).length;

  // Deadband keeps the shadow still while the pointer sits on a border.
  if (slot > current) {
    while (slot > current && clientY < mids[slot - 1] + SUBTASK_DROP_DEADBAND) slot -= 1;
  } else if (slot < current) {
    while (slot < current && clientY > mids[slot] - SUBTASK_DROP_DEADBAND) slot += 1;
  }

  els.subtaskList.insertBefore(subtaskShadow, rows[slot] ?? null);

  const after = subtaskShadow.getBoundingClientRect();
  const delta = before.top - after.top;
  if (delta && subtaskShadow.animate) {
    subtaskShadow.animate(
      [{ transform: `translateY(${delta}px)` }, { transform: "none" }],
      { duration: 150, easing: "ease-out" }
    );
  }
}

els.subtaskList.addEventListener("dragstart", (event) => {
  const handle = event.target.closest(".subtask-handle");
  const row = handle?.closest(".subtask-edit");
  if (!row) return;

  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", row.dataset.id || "");
  event.dataTransfer.setDragImage(row, 18, 18);

  draggedSubtask = row;
  dragPoint = null;
  subtaskShadow = makeSubtaskShadow(row);
  row.after(subtaskShadow);
  // Defer hiding so the browser can snapshot the row as the drag image.
  setTimeout(() => {
    if (draggedSubtask === row) row.classList.add("is-dragging");
  }, 0);
});

els.subtaskList.addEventListener("dragover", (event) => {
  if (!draggedSubtask) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  moveSubtaskShadow(event.clientY);
});

// Track the pointer anywhere on the page so dragend knows if it ended inside.
document.addEventListener("dragover", (event) => {
  if (draggedSubtask) dragPoint = { x: event.clientX, y: event.clientY };
});

els.subtaskList.addEventListener("drop", (event) => {
  if (!draggedSubtask) return;
  event.preventDefault();
  commitSubtaskDrag();
});

// Chrome can skip the drop when the pointer settles on a new row just before
// release, so fall back to committing from dragend when the pointer is inside.
els.subtaskList.addEventListener("dragend", () => {
  if (!draggedSubtask) return;
  if (dragPointInList()) commitSubtaskDrag();
  else clearSubtaskDrag();
});

els.editorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const task = tasks.find((item) => item.id === editingId);
  const text = els.editText.value.trim();

  if (!task) {
    closeEditor();
    return;
  }
  if (!text) {
    els.editText.focus();
    return;
  }

  task.text = text;
  task.note = els.editNote.value.trim().slice(0, 256);
  task.dueAt = els.editDue.value ? toTime(els.editDue.value, null) : null;
  task.priority =
    Number(els.editorForm.querySelector('input[name="priority"]:checked')?.value) || 1;
  task.workspace =
    els.editorForm.querySelector('input[name="workspace"]:checked')?.value === "work"
      ? "work"
      : "personal";
  task.subtasks = [...els.subtaskList.querySelectorAll(".subtask-edit")]
    .map((row) => ({
      id: row.dataset.id || makeId(),
      text: row.querySelector(".subtask-text").value.trim(),
      done: row.querySelector(".subtask-check").checked,
    }))
    .filter((subtask) => subtask.text);

  saveTasks("edit");
  closeEditor();
  render();
});

els.editorClose.addEventListener("click", closeEditor);
els.editorCancel.addEventListener("click", closeEditor);
els.editor.addEventListener("close", () => {
  editingId = null;
});

els.editorDelete.addEventListener("click", () => {
  const task = tasks.find((item) => item.id === editingId);
  if (!task) {
    closeEditor();
    return;
  }
  if (!confirm(`Delete "${task.text}"?`)) return;
  tasks = tasks.filter((item) => item.id !== editingId);
  saveTasks("delete");
  closeEditor();
  render();
});

els.clearDue.addEventListener("click", () => {
  els.editDue.value = "";
  updateClearDue();
  els.editDue.focus();
});

els.editDue.addEventListener("input", updateClearDue);
els.editNote.addEventListener("input", updateNoteCount);

els.subtaskAddBtn.addEventListener("click", addSubtask);

els.subtaskInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  addSubtask();
});

els.subtaskList.addEventListener("click", (event) => {
  const remove = event.target.closest(".subtask-remove");
  if (!remove) return;
  remove.closest(".subtask-edit").remove();
});

els.editor.addEventListener("click", (event) => {
  if (event.target !== els.editor) return;
  const rect = els.editor.getBoundingClientRect();
  const inside =
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
  if (!inside) closeEditor();
});

/* ---------- Task list ---------- */

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = els.input.value.trim();
  if (!text) {
    els.input.focus();
    return;
  }
  tasks.push({
    id: makeId(),
    text,
    done: false,
    createdAt: Date.now(),
    dueAt: null,
    note: "",
    priority: 2,
    workspace: workspaceFilter === "all" ? "personal" : workspaceFilter,
    subtasks: [],
  });
  const added = tasks[tasks.length - 1];
  saveTasks("add");
  els.input.value = "";
  if (filter === "done" || filter === "ended") filter = "all";
  render();
  openEditor(added.id);
});

els.filters.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;
  filter = button.dataset.filter;
  render();
});

els.workspaceFilter.addEventListener("change", () => {
  workspaceFilter = els.workspaceFilter.value;
  render();
});

els.sort.addEventListener("change", () => {
  sort = els.sort.value;
  render();
});

els.sortDir.addEventListener("click", () => {
  sortDir = sortDir === "desc" ? "asc" : "desc";
  updateSortDir();
  render();
});

els.list.addEventListener("change", (event) => {
  if (!event.target.matches(".task-toggle")) return;
  const id = event.target.closest(".task").dataset.id;
  const task = tasks.find((item) => item.id === id);
  if (!task) return;
  task.done = event.target.checked;
  saveTasks("toggle");
  render();
});

els.list.addEventListener("click", (event) => {
  if (event.target.closest(".task-toggle")) return;
  const row = event.target.closest(".task");
  if (!row) return;
  openEditor(row.dataset.id);
});

/* ---------- Settings menu ---------- */

function setSettingsOpen(open) {
  els.settingsMenu.hidden = !open;
  els.settingsToggle.setAttribute("aria-expanded", String(open));
}

function closeSettings() {
  setSettingsOpen(false);
}

els.settingsToggle.addEventListener("click", () => {
  setSettingsOpen(els.settingsMenu.hidden);
});

els.monitorCheckbox.addEventListener("change", closeSettings);

els.settingsMenu.addEventListener("click", (event) => {
  if (event.target.closest("a.settings-item")) closeSettings();
});

document.addEventListener("click", (event) => {
  if (els.settingsMenu.hidden) return;
  if (els.settings.contains(event.target)) return;
  closeSettings();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeSettings();
});

/* ---------- Import / export ---------- */

function dateStamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

els.exportBtn.addEventListener("click", () => {
  closeSettings();
  if (!tasks.length) {
    toast("Nothing to export yet.");
    return;
  }
  const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `todolist-tasks-${dateStamp()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Exported ${tasks.length} task${tasks.length === 1 ? "" : "s"}.`);
});

els.importBtn.addEventListener("click", () => {
  els.importFile.click();
  closeSettings();
});

els.importFile.addEventListener("change", async () => {
  const file = els.importFile.files?.[0];
  if (!file) return;

  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data)
      ? data
      : Array.isArray(data?.tasks)
        ? data.tasks
        : null;
    if (!list) throw new Error("Unexpected shape");

    const incoming = list.map(normalizeTask).filter(Boolean);
    const known = new Set(tasks.map((task) => task.id));

    for (const task of incoming) {
      if (known.has(task.id)) task.id = makeId();
      known.add(task.id);
      tasks.push(task);
    }

    if (incoming.length) {
      saveTasks("import");
      render();
      toast(`Imported ${incoming.length} task${incoming.length === 1 ? "" : "s"}.`);
    } else {
      toast("That file has no tasks.");
    }
  } catch {
    toast("That file isn't a task export.");
  } finally {
    els.importFile.value = "";
  }
});

/* ---------- Theme toggle ---------- */

setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light", false);

els.themeToggle.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(next);
});

/* ---------- Boot ---------- */

els.date.textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
}).format(new Date());

window.addEventListener("storage", (event) => {
  if (event.key === THEME_KEY) {
    setTheme(event.newValue === "dark" ? "dark" : "light", false);
    return;
  }
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  tasks = loadTasks();
  if (els.editor.open) closeEditor();
  render();
});

window.addEventListener("todos:reload", () => {
  tasks = loadTasks();
  if (els.editor.open) closeEditor();
  render();
});

window.addEventListener("focus", tickTimers);

setInterval(tickTimers, 1000);

updateSortDir();
render();
