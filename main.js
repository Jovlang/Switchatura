const { Keymap, Notice, Platform, Plugin, PluginSettingTab, Setting, SuggestModal, normalizePath, parseFrontMatterAliases } = require("obsidian");

const normalize = (text) => text.normalize("NFC").toLowerCase();
const displayName = (file) => file.extension === "md" ? file.basename : file.name;
const fileTypeRank = (file) => {
  switch (file.extension.toLowerCase()) {
    case "md": return 0;
    case "pdf": return 1;
    case "json":
    case "mp3": return 3;
    default: return 2;
  }
};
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
    this.setPlaceholder(includeFolderPath ? "Search filenames, aliases, and paths…" : "Search filenames and aliases…");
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
    const needle = normalize(query).trim();
    const terms = this.terms = needle ? needle.split(/\s+/) : [];
    const { vault, workspace, metadataCache } = this.app;
    this.emptyStateText = terms.length ? "No matching files" : "No recent files";
    if (!terms.length) {
      return [...new Set(workspace.getLastOpenFiles())]
        .map((path) => vault.getFileByPath(path))
        .filter(Boolean)
        .map((file) => ({ file }));
    }

    const containsAll = (text) => terms.every((term) => text.includes(term));
    const startsWithTerm = (text) => terms.some((term) => text.startsWith(term));
    const rankMatch = (text) => {
      if (text === needle) return 0;
      if (!containsAll(text)) return Infinity;
      return startsWithTerm(text) ? 1 : 2;
    };

    const matches = [];
    for (const file of vault.getFiles()) {
      const name = normalize(file.name);
      let rank = normalize(displayName(file)) === needle ? 0 : rankMatch(name);
      let alias;
      if (rank !== 0 && file.extension === "md") {
        const frontmatter = metadataCache.getFileCache(file)?.frontmatter;
        for (const candidate of parseFrontMatterAliases(frontmatter ?? null) ?? []) {
          const aliasRank = rankMatch(normalize(candidate));
          if (aliasRank < rank) {
            alias = candidate;
            rank = aliasRank;
          }
        }
      }
      if (rank === Infinity && this.includeFolderPath && containsAll(normalize(file.path))) {
        rank = startsWithTerm(name) ? 3 : 4;
      }
      if (rank !== Infinity) matches.push({ file, alias, rank });
    }
    if (matches.length) return matches.sort((a, b) =>
      Number(a.file.path.includes("/")) - Number(b.file.path.includes("/"))
      || a.rank - b.rank
      || Number(!!a.alias) - Number(!!b.alias)
      || fileTypeRank(a.file) - fileTypeRank(b.file)
      || displayName(a.file).localeCompare(displayName(b.file))
      || a.file.path.localeCompare(b.file.path));

    const name = noteName(query);
    if (validNoteName(name)) return [{ newNoteName: name }];
    this.emptyStateText = "No matching files. Enter a valid filename to create a note.";
    return [];
  }

  renderSuggestion(suggestion, el) {
    if ("newNoteName" in suggestion) {
      el.createDiv({ cls: "suggestion-title", text: "Create note: " + suggestion.newNoteName });
      return;
    }
    const { file, alias } = suggestion;
    const name = displayName(file);
    const folder = file.path.slice(0, -file.name.length).replace(/\/$/, "");
    if (alias) {
      renderMatchText(el.createDiv({ cls: "suggestion-title" }), alias, matchMask(normalize(alias), this.terms));
      el.createDiv({ cls: "suggestion-note switchatura-folder", text: folder ? folder + "/" + name : name });
      return;
    }
    const usePath = this.includeFolderPath && !!folder;
    const mask = this.terms.length ? matchMask(normalize(usePath ? file.path : file.name), this.terms) : null;
    renderMatchText(el.createDiv({ cls: "suggestion-title" }), name, mask,
      usePath ? normalize(folder + "/").length : 0);
    if (folder) {
      renderMatchText(el.createDiv({ cls: "suggestion-note switchatura-folder" }), folder, usePath ? mask : null);
    }
  }

  onChooseSuggestion(suggestion, event) {
    const inNewTab = !!event && Keymap.isModifier(event, "Mod");
    if ("newNoteName" in suggestion) {
      void this.createNote(suggestion.newNoteName, false, inNewTab);
      return;
    }
    void this.openFile(suggestion.file, inNewTab);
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
