# Switchatura

A keyboard-first file switcher for Obsidian by Jovlang. It finds files by name, notes by frontmatter alias, and optionally files by folder path. Unlike Obsidian’s built-in Quick Switcher, it uses **substring matching, not fuzzy matching**: every search term must appear as a continuous run of characters, but the terms can come in any order.

## Install

Requires **Obsidian 1.8.9 or later**. No build step or external dependencies.

1. Create a folder named `switchatura` inside your vault’s `.obsidian/plugins/` directory.
2. Download [`main.js`](./main.js), [`manifest.json`](./manifest.json), and [`styles.css`](./styles.css) into that folder. The files should be directly inside `.obsidian/plugins/switchatura/`, not in another nested folder.
3. Reload Obsidian and enable **Switchatura** under **Settings → Community plugins**.
4. Open the command palette and run **Switchatura: Open**. To assign a shortcut, find the same command under **Settings → Hotkeys**.

To use **Ctrl+O** (Windows/Linux) or **Cmd+O** (macOS), remove that shortcut from the built-in **Quick switcher: Open quick switcher** command first, then assign it to Switchatura. You can leave the built-in plugin enabled.

## Use

Open Switchatura without typing to see recently opened files. As you type, matching text is highlighted and folder paths are shown in muted text.

| Key | Action |
| --- | --- |
| **↑ / ↓** | Move through the results. |
| **Enter** | Open the selected result. If nothing matches and the typed name is valid, the **Create note** result opens a new Markdown note. |
| **Ctrl+Enter** / **Cmd+Enter** on macOS | Open the selected result, or the new note, in a new tab. |
| **Shift+Enter** | Create a Markdown note from the typed name even when results match. |
| **Esc** | Close the switcher. |

New notes are blank and use Obsidian’s **Default location for new notes**. Type a note name, not a folder path. Switchatura won’t overwrite an existing file.

## How search works

Search is case-insensitive. All terms must match the same filename, the same alias, or, if enabled, the same full path. Switchatura doesn’t search note contents or combine terms from different aliases.

| Query | Example result |
| --- | --- |
| `notes dai` | Matches `Daily Notes.md`: word order doesn’t matter. |
| `dn` | Does **not** match `Daily Notes.md`: `d` and `n` aren’t adjacent. |
| `arch` | Ranks `Arch.md` above `4SB archive.md` when both are at the vault root. |
| `ubu` | Ranks `Ubuntu.md` above `Ubuntu Studio.md` when both are at the vault root. |

**Ranking:** Files at the vault root come before files in subfolders. Within those groups, exact filename or alias matches come first, then names or aliases that start with a search term, then other substring matches. Folder-path-only matches come last within their group. For otherwise tied results, Markdown notes come first, then PDFs, then other file types, with JSON and MP3 files last.

### Frontmatter aliases

For example, add this to `Project North.md`:

```yaml
---
aliases:
  - Road Map
  - North Plan
---
```

Searching `map road` shows **Road Map** with **Project North** underneath. Selecting it opens the original note; it does not create a new file. Each file is shown at most once.

### Include folder paths

Enable **Settings → Switchatura → Include folder paths** to match the full vault-relative path as well as filenames and aliases. It’s off by default. For example, `plans q4` can find `Work/Plans/Q4 Review.md` using a term from the folder and one from the filename.

## Update an existing installation

Replace `main.js`, `manifest.json`, and `styles.css` in the plugin folder, keep your `data.json` if present, and reload Obsidian.

**Upgrading from 1.2.1 or earlier:** the plugin ID changed from `betterswitcher` to `switchatura`. Disable the old installation and follow the install steps for the new folder. Copy `data.json` from the old folder if it exists, and reassign any custom hotkeys to **Switchatura: Open**.
