// Restaurant Signage – Admin-Panel: Ordner (Layouts, Medien, Präsentationen) und Tags.
// Methoden von SignagePanel (panel.js), dort per mixin() eingehängt – `this` ist das Panel.
import { h, modal, field, confirmBox, sel } from "./ui.js";
import { toMm } from "./print-templates.js";

export class FoldersPart {
  // ================================================================== LAYOUTS
  // tags used anywhere (layouts and theme events), for suggestions
  allTags() {
    const set = new Map();
    for (const o of [...this.data.layouts, ...this.data.events]) {
      for (const t of o.tags || []) if (!set.has(t.toLowerCase())) set.set(t.toLowerCase(), t);
    }
    return [...set.values()].sort((a, b) => a.localeCompare(b, "de"));
  }

  tagMatch(obj, tags) {
    const want = new Set((tags || []).map((t) => t.toLowerCase()));
    return (obj.tags || []).some((t) => want.has(t.toLowerCase()));
  }

  formatLabel(w, hgt, purpose) {
    if (purpose === "print") return `Druck ${String(toMm(w)).replace(".", ",")} × ${String(toMm(hgt)).replace(".", ",")} mm`;
    const names = { "3840x2160": "4K Querformat", "2160x3840": "4K Hochformat", "1920x1080": "Full HD Querformat", "1080x1920": "Full HD Hochformat" };
    return names[`${w}x${hgt}`] || `${w}×${hgt} ${w >= hgt ? "Querformat" : "Hochformat"}`;
  }

  // ------------------------------------------------------------------ own folders (layouts per purpose, presentations)
  // obj.folder = "Events/Weihnachten/Weihnachtsfeiern". Folders are also kept in the settings
  // (layout_folders[purpose], presentation_folders[""]) so that empty ones survive.
  // coll: "layouts" | "presentations"; scope: purpose of the layouts, "" for presentations
  normFolder(p) { return String(p || "").split("/").map((x) => x.trim()).filter(Boolean).join("/"); }

  folderParent(p) { const i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); }

  folderName(p) { return p.slice(p.lastIndexOf("/") + 1); }

  folderLabel(p) { return this.normFolder(p).split("/").join(" › "); }

  folderObjs(coll, scope) {
    return coll === "layouts" ? this.data.layouts.filter((l) => (l.purpose || "item") === scope) : this.data[coll];
  }

  folderStore(coll) { return coll === "layouts" ? "layout_folders" : "presentation_folders"; }

  folders(coll, scope) {
    const set = new Set();
    const add = (p) => { const parts = this.normFolder(p).split("/").filter(Boolean); for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join("/")); };
    for (const o of this.folderObjs(coll, scope)) add(o.folder);
    for (const p of ((this.data.settings[this.folderStore(coll)] || {})[scope] || [])) add(p);
    const ci = (a, b) => a.localeCompare(b, "de", { sensitivity: "base", numeric: true });
    return [...set].sort((a, b) => {
      const x = a.split("/"), y = b.split("/");
      for (let i = 0; i < Math.min(x.length, y.length); i++) { const c = ci(x[i], y[i]); if (c) return c; }
      return x.length - y.length;
    });
  }

  subfolders(coll, scope, parent) { return this.folders(coll, scope).filter((p) => this.folderParent(p) === parent); }

  objsIn(coll, scope, path, deep = false) {
    return this.folderObjs(coll, scope).filter((o) => this.normFolder(o.folder) === path || (deep && path && this.normFolder(o.folder).startsWith(path + "/")));
  }

  async saveFolders(coll, scope, list) {
    const key = this.folderStore(coll);
    const all = { ...(this.data.settings[key] || {}) };
    all[scope] = [...new Set(list.map((p) => this.normFolder(p)).filter(Boolean))].sort();
    await this.api("PUT", "/settings", { [key]: all });
    this.data.settings[key] = all;
  }

  async patchColl(coll, items) {
    if (items.length) await this._hass.callWS({ type: "restaurant_signage/upsert", collection: coll, items });
    await this.refresh(false);
  }

  askText(title, label, value = "", hint = "") {
    return new Promise((resolve) => {
      const inp = h("input", { type: "text", value, style: { width: "100%" } });
      let done = false;
      const finish = (v, c) => { if (done) return; done = true; c(); resolve(v); };
      const dlg = modal(this.root, title, h("div", null, field(label, inp), hint ? h("p", { class: "muted", style: { fontSize: "12px" } }, hint) : null), [
        ["Abbrechen", (c) => finish(null, c)],
        ["OK", (c) => finish(inp.value, c), "primary"],
      ]);
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") finish(inp.value, dlg.close); if (e.key === "Escape") finish(null, dlg.close); });
      setTimeout(() => { inp.focus(); inp.select(); }, 30);
    });
  }

  async newFolder(coll, scope, parent) {
    const name = this.normFolder(await this.askText(parent ? `Neuer Ordner in „${this.folderLabel(parent)}“` : "Neuer Ordner", "Name",
      "", "Mit / lassen sich mehrere Ebenen auf einmal anlegen, z. B. „Weihnachten/Weihnachtsfeiern“."));
    if (!name) return null;
    const path = parent ? `${parent}/${name}` : name;
    await this.saveFolders(coll, scope, [...this.folders(coll, scope), path]);
    return path;
  }

  async renameFolder(coll, scope, path) {
    const name = this.normFolder(await this.askText("Ordner umbenennen", "Name", this.folderName(path)));
    if (!name || name === this.folderName(path)) return null;
    const parent = this.folderParent(path);
    const to = parent ? `${parent}/${name}` : name;
    const map = (p) => (p === path ? to : p.startsWith(path + "/") ? to + p.slice(path.length) : p);
    const folders = this.folders(coll, scope).map(map);
    await this.patchColl(coll, this.objsIn(coll, scope, path, true).map((o) => ({ id: o.id, folder: map(this.normFolder(o.folder)) })));
    await this.saveFolders(coll, scope, folders);
    this.toast(`Ordner heißt jetzt „${name}“`);
    return to;
  }

  async deleteFolder(coll, scope, path) {
    const n = this.objsIn(coll, scope, path, true).length;
    const parent = this.folderParent(path);
    const what = coll === "layouts" ? ["Layout", "Layouts"] : ["Präsentation", "Präsentationen"];
    if (!(await confirmBox(this.root, `Ordner „${this.folderName(path)}“ löschen?` + (n
      ? ` ${n === 1 ? `Die ${what[0]}` : `Die ${n} ${what[1]}`} darin (samt Unterordnern) ${n === 1 ? "kommt" : "kommen"} nach „${parent ? this.folderLabel(parent) : "oberste Ebene"}“ – es wird nichts anderes gelöscht.` : "")))) return false;
    const map = (p) => (p === path ? parent : p.startsWith(path + "/") ? (parent ? parent + "/" : "") + p.slice(path.length + 1) : p);
    const folders = this.folders(coll, scope).filter((p) => p !== path).map(map);
    await this.patchColl(coll, this.objsIn(coll, scope, path, true).map((o) => ({ id: o.id, folder: map(this.normFolder(o.folder)) })));
    await this.saveFolders(coll, scope, folders);
    return true;
  }

  // move an object into a folder (layouts also into another purpose); keeps the folder it leaves
  async moveToFolder(coll, obj, scope, folder) {
    const from = coll === "layouts" ? obj.purpose || "item" : "", old = this.normFolder(obj.folder);
    folder = this.normFolder(folder);
    if (from === scope && old === folder) return;
    const known = (this.data.settings[this.folderStore(coll)] || {})[from] || [];
    if (old && !known.includes(old)) await this.saveFolders(coll, from, this.folders(coll, from));
    await this.save(coll, coll === "layouts" ? { id: obj.id, purpose: scope, folder } : { id: obj.id, folder });
    if (folder && !this.folders(coll, scope).includes(folder)) await this.saveFolders(coll, scope, [...this.folders(coll, scope), folder]);
    this.toast(`„${obj.name}“ → ${folder ? this.folderLabel(folder) : "oberste Ebene"}`);
  }

  moveDialog(coll, obj, after) {
    const scope = coll === "layouts" ? obj.purpose || "item" : "";
    const st = { v: this.normFolder(obj.folder) };
    const opts = [["", "– oberste Ebene –"], ...this.folders(coll, scope).map((p) => [p, "  ".repeat(p.split("/").length - 1) + this.folderName(p)])];
    const nameInp = h("input", { type: "text", placeholder: "optional: neuer Unterordner darin" });
    modal(this.root, `„${obj.name}“ verschieben`, h("div", null,
      field("Ordner", sel(st, "v", opts)),
      field("Neuer Ordner", nameInp),
      h("p", { class: "muted", style: { fontSize: "12px" } }, "Tipp: Lässt sich auch direkt auf einen Ordner ziehen.")), [
      ["Abbrechen", (c) => c()],
      ["Verschieben", async (c) => {
        const extra = this.normFolder(nameInp.value);
        c();
        await this.moveToFolder(coll, obj, scope, [st.v, extra].filter(Boolean).join("/"));
        if (after) after();
      }, "primary"],
    ]);
  }

  // drag target: dropping a card / row moves it into this folder (layouts: and purpose)
  folderDrop(el, coll, scope, folder, after) {
    const type = coll === "layouts" ? "text/x-signage-layout" : "text/x-signage-presentation";
    el.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes(type)) { e.preventDefault(); el.classList.add("over"); } });
    el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("over"); });
    el.addEventListener("drop", async (e) => {
      e.preventDefault(); el.classList.remove("over");
      const obj = this.data[coll].find((o) => o.id === e.dataTransfer.getData(type));
      if (obj) { await this.moveToFolder(coll, obj, scope, folder); after(); }
    });
    return el;
  }

  // layout wrappers (also used by the layout editor)
  layoutFolders(purpose) { return this.folders("layouts", purpose); }

  layoutSubfolders(purpose, parent) { return this.subfolders("layouts", purpose, parent); }

  layoutsIn(purpose, path, deep = false) { return this.objsIn("layouts", purpose, path, deep); }

  newLayoutFolder(purpose, parent) { return this.newFolder("layouts", purpose, parent); }

  renameLayoutFolder(purpose, path) { return this.renameFolder("layouts", purpose, path); }

  deleteLayoutFolder(purpose, path) { return this.deleteFolder("layouts", purpose, path); }

  moveLayoutDialog(lay, after) { this.moveDialog("layouts", lay, after); }

  layoutDrop(el, purpose, folder, after) { return this.folderDrop(el, "layouts", purpose, folder, after); }

  // presentations: name with folder path (for selects), sorted
  presLabel(p) { return (p.folder ? this.folderLabel(p.folder) + " › " : "") + (p.name || ""); }

  presSorted() {
    return [...this.data.presentations].sort((a, b) => this.presLabel(a).localeCompare(this.presLabel(b), "de", { sensitivity: "base", numeric: true }));
  }
}
