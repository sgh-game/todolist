# ToDoList

A quiet, local-first todo list. No accounts, no server — everything stays in your browser.

## Features

- Add, edit, complete, and delete tasks
- An optional note on each task, up to 256 characters
- Due dates with live remaining-time labels
- Importance levels, workspaces (Personal / Work), and sub-tasks
- Reorder sub-tasks by dragging the grip handle
- Sort by importance, created time, or end time, in either direction
- Filters for All, Active, Done, and Ended (past due but still open)
- Right-to-left support: Persian text is detected and set in Vazirmatn
- Paper-textured light theme and a warm dark theme
- Import and export tasks as JSON
- A built-in storage monitor for inspecting what is saved

## Run

Open `index.html` in a browser, or serve the folder locally:

```sh
python3 -m http.server 8000
```

Then visit <http://localhost:8000>. There is no build step and no dependencies.

## Storage

Tasks are saved in `localStorage` under `todos.v1`. The theme choice and the
storage-monitor setting are stored beside it. Use **Settings → Export** to keep
a backup, and **Settings → Import** to load one back.

## Source

<https://github.com/sgh-game/todolist>
