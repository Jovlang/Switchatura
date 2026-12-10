const { Notice, Plugin, PluginSettingTab, Setting, SuggestModal, normalizePath } = require("obsidian");

const normalize = (text) => text.normalize("NFC").toLowerCase();
const noteName = (text) => text.trim().replace(/\.md$/i, "").trim();
const validNoteName = (name) => !!name && !name.startsWith(".") && !/[<>:"/\\|?*\x00-\x1f]/.test(name);

class SwitcherModal extends SuggestModal {
  constructor(app, includeFolderPath) {
    super(app);
    this.includeFolderPath = includeFolderPath;
    this.setPlaceholder(includeFolderPath ? "Search filenames and folder paths…" : "Search filenames…");
    this.setInstructions([
      { command: "↑ ↓", purpose: "navigate" },
      { command: "↵", purpose: "open or create" },
      { command: "⇧ ↵", purpose: "create note" },
      { command: "esc", purpose: "close" }
    ]);
    this.scope.register(["Shift"], "Enter", (event) => {
      if (event.isComposing) return;
      if (!event.repeat) void this.createNote(noteName(this.inputEl.value), true);
      return false;
    });
  }

  getSuggestions(query) {
    const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
    this.emptyStateText = terms.length ? "No matching files" : "Type to find a file";
    if (!terms.length) return [];

    const nameMatches = [];
    const pathMatches = [];
    for (const file of this.app.vault.getFiles()) {
      const name = normalize(file.name);
      if (terms.every((term) => name.includes(term))) {
        nameMatches.push(file);
      } else if (this.includeFolderPath) {
        const path = normalize(file.path);
        if (terms.every((term) => path.includes(term))) pathMatches.push(file);
      }
    }
    const byPriority = (a, b) =>
      Number(a.path.includes("/")) - Number(b.path.includes("/"))
      || a.name.localeCompare(b.name)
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
    el.createDiv({ cls: "suggestion-title", text: file.extension === "md" ? file.basename : file.name });
    const folder = file.path.slice(0, -file.name.length).replace(/\/$/, "");
    if (folder) el.createDiv({ cls: "suggestion-note switchatura-folder", text: folder });
  }

  onChooseSuggestion(file) {
    if ("newNoteName" in file) {
      void this.createNote(file.newNoteName);
      return;
    }
    void this.openFile(file);
  }

  async createNote(name, closeOnSuccess = false) {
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
      await this.openFile(file);
    } catch (error) {
      new Notice("Switchatura: Could not create note. " + (error?.message ?? ""));
    } finally {
      this.creating = false;
    }
  }

  openFile(file) {
    return this.app.workspace.getLeaf(false).openFile(file).catch(() => {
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
