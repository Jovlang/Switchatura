const { Keymap, Notice, Platform, Plugin, PluginSettingTab, Setting, SuggestModal, normalizePath } = require("obsidian");

const normalize = (text) => text.normalize("NFC").toLowerCase();
const displayName = (file) => file.extension === "md" ? file.basename : file.name;
const noteName = (text) => text.trim().replace(/\.md$/i, "").trim();
const validNoteName = (name) => !!name && !name.startsWith(".") && !/[<>:"/\\|?*\x00-\x1f]/.test(name);

function matchMask(text, terms) {
  const mask = new Uint8Array(text.length);
  for (const term of terms) {
    for (let i = text.indexOf(term); i !== -1; i = text.indexOf(term, i + 1)) {
      mask.fill(1, i, i + term.length);
    }
  }
  return mask;
}

function renderMatchText(el, text, mask, offset = 0) {
  if (!mask) {
    el.append(text);
    return;
  }
  let buffer = "";
  let highlighted = false;
  const flush = () => {
    if (!buffer) return;
    if (highlighted) el.createSpan({ cls: "suggestion-highlight", text: buffer });
    else el.append(buffer);
    buffer = "";
  };
  // Track offsets in the lowercased search string without slicing displayed Unicode characters.
  for (const character of text.normalize("NFC")) {
    const end = offset + character.toLowerCase().length;
    const matched = mask.subarray(offset, end).includes(1);
    if (matched !== highlighted) {
      flush();
      highlighted = matched;
    }
    buffer += character;
    offset = end;
  }
  flush();
}

class SwitcherModal extends SuggestModal {
  constructor(app, includeFolderPath) {
    super(app);
    this.includeFolderPath = includeFolderPath;
    this.terms = [];
    this.setPlaceholder(includeFolderPath ? "Search filenames and folder paths…" : "Search filenames…");
    this.setInstructions([
      { command: "↑ ↓", purpose: "navigate" },
      { command: "↵", purpose: "open or create" },
      { command: Platform.isMacOS ? "⌘ ↵" : "Ctrl ↵", purpose: "open in new tab" },
      { command: "⇧ ↵", purpose: "create note" },
      { command: "esc", purpose: "close" }
    ]);
    this.scope.register(["Mod"], "Enter", (event) => {
      if (event.isComposing) return;
      if (!event.repeat) this.selectActiveSuggestion(event);
      return false;
    });
    this.scope.register(["Shift"], "Enter", (event) => {
      if (event.isComposing) return;
      if (!event.repeat) void this.createNote(noteName(this.inputEl.value), true);
      return false;
    });
  }

  getSuggestions(query) {
    const terms = this.terms = normalize(query).trim().split(/\s+/).filter(Boolean);
    this.emptyStateText = terms.length ? "No matching files" : "No recent files";
    if (!terms.length) {
      const { vault, workspace } = this.app;
      return [...new Set(workspace.getLastOpenFiles())]
        .map((path) => vault.getFileByPath(path))
        .filter(Boolean);
    }

    const nameMatches = [];
    const pathMatches = [];
    const prefixMatches = new Set();
    for (const file of this.app.vault.getFiles()) {
      const name = normalize(file.name);
      if (terms.every((term) => name.includes(term))) {
        nameMatches.push(file);
      } else {
        if (!this.includeFolderPath) continue;
        const path = normalize(file.path);
        if (!terms.every((term) => path.includes(term))) continue;
        pathMatches.push(file);
      }
      if (terms.some((term) => name.startsWith(term))) prefixMatches.add(file);
    }
    const byPriority = (a, b) =>
      Number(a.path.includes("/")) - Number(b.path.includes("/"))
      || Number(prefixMatches.has(b)) - Number(prefixMatches.has(a))
      || displayName(a).localeCompare(displayName(b))
      || a.path.localeCompare(b.path);
    const matches = nameMatches.sort(byPriority).concat(pathMatches.sort(byPriority));
    if (matches.length) return matches;

    const name = noteName(query);
    if (validNoteName(name)) return [{ newNoteName: name }];
    this.emptyStateText = "No matching files. Enter a valid filename to create a note.";
    return [];
  }

  renderSuggestion(file, el) {
    if ("newNoteName" in file) {
      el.createDiv({ cls: "suggestion-title", text: "Create note: " + file.newNoteName });
      return;
    }
    const name = displayName(file);
    const folder = file.path.slice(0, -file.name.length).replace(/\/$/, "");
    const usePath = this.includeFolderPath && !!folder;
    const mask = this.terms.length ? matchMask(normalize(usePath ? file.path : file.name), this.terms) : null;
    renderMatchText(el.createDiv({ cls: "suggestion-title" }), name, mask,
      usePath ? normalize(folder + "/").length : 0);
    if (folder) {
      renderMatchText(el.createDiv({ cls: "suggestion-note switchatura-folder" }), folder, usePath ? mask : null);
    }
  }

  onChooseSuggestion(file, event) {
    const inNewTab = !!event && Keymap.isModifier(event, "Mod");
    if ("newNoteName" in file) {
      void this.createNote(file.newNoteName, false, inNewTab);
      return;
    }
    void this.openFile(file, inNewTab);
  }

  async createNote(name, closeOnSuccess = false, inNewTab = false) {
    if (!validNoteName(name)) {
      new Notice("Switchatura: Enter a valid note name without a folder path.");
      return;
    }
    if (this.creating) return;
    this.creating = true;
    try {
      const { fileManager, vault, workspace } = this.app;
      const filename = name + ".md";
      const source = workspace.getActiveFile()?.path ?? "";
      const folder = fileManager.getNewFileParent(source, filename);
      const path = normalizePath(folder.path + "/" + filename);
      if (vault.getAbstractFileByPath(path)) {
        new Notice("Switchatura: A file or folder already exists at " + path);
        return;
      }
      const file = await vault.create(path, "");
      if (closeOnSuccess) this.close();
      await this.openFile(file, inNewTab);
    } catch (error) {
      new Notice("Switchatura: Could not create note. " + (error?.message ?? ""));
    } finally {
      this.creating = false;
    }
  }

  openFile(file, inNewTab) {
    return this.app.workspace.getLeaf(inNewTab ? "tab" : false).openFile(file).catch(() => {
      new Notice(`Switchatura: Could not open ${file.path}`);
    });
  }
}

class SwitchaturaSettings extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    this.containerEl.empty();
    new Setting(this.containerEl)
      .setName("Include folder paths")
      .setDesc("Allow matches in folder paths as well as filenames. Filename matches come first.")
      .addToggle((toggle) => toggle
        .setValue(this.plugin.includeFolderPath)
        .onChange(async (value) => {
          this.plugin.includeFolderPath = value;
          await this.plugin.saveData({ includeFolderPath: value });
        }));
  }
}

module.exports = class Switchatura extends Plugin {
  async onload() {
    this.includeFolderPath = (await this.loadData())?.includeFolderPath === true;
    this.addSettingTab(new SwitchaturaSettings(this.app, this));
    this.addCommand({
      id: "open",
      name: "Open",
      callback: () => {
        this.switcher = new SwitcherModal(this.app, this.includeFolderPath);
        this.switcher.open();
      }
    });
  }

  onunload() {
    this.switcher?.close();
  }
};
