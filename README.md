# Switchatura

A small Obsidian file switcher by Jovlang. Each search term must match a contiguous substring, but terms can appear in any order. Search is case-insensitive and checks filenames and frontmatter aliases. Enable **Include folder paths** in the plugin settings to also search paths. Files at the vault root rank above matches in subfolders. Within each group, exact matches come before prefix matches, then other substring matches. Path-only matches come last within their group.

## Install manually

1. Copy `main.js`, `manifest.json`, and `styles.css` into `.obsidian/plugins/switchatura/` in your vault.
2. Reload Obsidian and enable **Switchatura** under **Settings → Community plugins**.
3. In **Settings → Hotkeys**, bind **Switchatura: Open** to your preferred shortcut. To use Ctrl+O (Cmd+O on macOS), remove that binding from the built-in Quick Switcher first.

Upgrading from 1.2.1 or earlier: the plugin ID changed from `betterswitcher` to `switchatura`. Disable the old installation before enabling the new one. Copy `data.json` from the old plugin folder if it exists, and reassign any custom hotkeys to the new command.

## Use

Open Switchatura without typing to see recently opened files. When you type, matched text is highlighted in filenames, aliases, and enabled folder paths. An alias result shows the underlying note below it and opens that note.

- **↑ / ↓**: Navigate matches.
- **Enter**: Open the selected match, or create a Markdown note if there are no matches.
- **Ctrl/Cmd+Enter**: Open the selected match (or the new note) in a new tab.
- **Shift+Enter**: Create a Markdown note with the typed name even if there are matches.
- **Esc**: Close the switcher.

New notes use Obsidian's configured destination. Existing files are not overwritten. There is no build step and no external dependency.
