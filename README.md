# ToDoList

A quiet, local-first todo list. No accounts, no server — everything stays in your browser.

## Features

- Add, edit, complete, and delete tasks
- Due dates with live remaining-time labels
- Importance levels, workspaces, and sub-tasks
- Sort by importance, created time, or end time
- Filters for All, Active, Done, and Ended tasks
- Light and dark themes
- Import and export tasks as JSON

## Run

Open `index.html` in a browser, or serve the folder locally:

```sh
python3 -m http.server 8000
```

Then visit <http://localhost:8000>.

## Storage

Tasks are saved in `localStorage` under `todos.v1`. Use the settings menu to export a backup.
