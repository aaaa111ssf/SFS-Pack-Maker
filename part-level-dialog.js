// 统一层级弹窗：按装配分组，整组和单个小零件都能调层级数值
import { applyPartLevels, layeredParts } from "./project.js";

const $ = (id) => document.getElementById(id);

export function createPartLevelDialog(ctx) {
  const { doc, partLayerView, componentForPart, change } = ctx;

  function partLevelRows() {
    const project = doc(), view = partLayerView(project);
    // 前景在上，跟左边零件列表一个顺序
    const ordered = layeredParts(project.parts, project.customLayerOrder, view).reverse();
    let maxLayer = 0;
    for (const part of ordered) if (Number.isFinite(part.layer) && part.layer > maxLayer) maxLayer = part.layer;
    // 没填过数值的，按从后往前的顺序补一个比现有最大值更大的数
    const values = new Map();
    let next = maxLayer;
    for (let index = ordered.length - 1; index >= 0; index--) {
      const part = ordered[index];
      values.set(part.id, Number.isFinite(part.layer) ? part.layer : ++next);
    }
    return ordered.map(part => ({ part, level: values.get(part.id) }));
  }

  function fillPartLevelDialog() {
    const list = $("part-level-list");
    list.replaceChildren();
    // 按所属装配分组，同组的排在一起，组内保持当前从前往后的顺序
    const groups = new Map();
    for (const { part, level } of partLevelRows()) {
      const owner = componentForPart(part.id);
      const key = owner ? owner.id : "";
      if (!groups.has(key)) groups.set(key, { owner, entries: [] });
      groups.get(key).entries.push({ part, level });
    }
    for (const { owner, entries } of groups.values()) {
      const section = document.createElement("section");
      section.className = "part-level-group";
      const groupName = owner ? owner.name : "未编组零件";
      // 组头：整组一起调
      const head = document.createElement("div");
      head.className = "part-level-group-head";
      const title = document.createElement("span");
      title.className = "part-level-group-name";
      const tag = document.createElement("em");
      tag.className = "part-level-tag";
      tag.textContent = owner ? "装配" : "未编组";
      const name = document.createElement("strong");
      name.textContent = groupName;
      name.title = groupName;
      const count = document.createElement("small");
      count.textContent = entries.length + " 个零件";
      title.append(tag, name, count);
      const groupFront = document.createElement("input");
      groupFront.type = "checkbox";
      groupFront.className = "part-level-front part-level-group-front";
      groupFront.title = "整组设为前景固定";
      groupFront.setAttribute("aria-label", groupName + " 整组前景固定");
      const groupInput = document.createElement("input");
      groupInput.type = "number";
      groupInput.step = "any";
      groupInput.className = "part-level-input part-level-group-input";
      groupInput.title = "整组层级：改这个数，组里所有小零件一起上下挪";
      groupInput.setAttribute("aria-label", groupName + " 整组层级");
      head.append(title, groupFront, groupInput);
      section.append(head);

      const rows = [];
      for (const { part, level } of entries) {
        const row = document.createElement("label");
        row.className = "part-level-row";
        row.dataset.partId = part.id;
        const partName = document.createElement("span");
        partName.className = "part-level-name";
        partName.textContent = part.name;
        partName.title = part.name;
        const meta = document.createElement("small");
        meta.className = "part-level-meta";
        meta.textContent = [part.kind === "pipe" && "管路", part.kind === "panel" && "面片",
          part.kind === "fairing" && "整流罩"].filter(Boolean).join(" · ");
        const pin = document.createElement("input");
        pin.type = "checkbox";
        pin.className = "part-level-front";
        pin.checked = part.front === true;
        pin.title = "前景固定：始终排在普通零件前面";
        pin.setAttribute("aria-label", part.name + " 前景固定");
        const input = document.createElement("input");
        input.type = "number";
        input.step = "any";
        input.className = "part-level-input";
        input.value = String(level);
        input.setAttribute("aria-label", part.name + " 层级");
        input.addEventListener("keydown", (event) => {
          if (event.key === "Enter") { event.preventDefault(); applyPartLevelDialog(); }
        });
        row.append(partName, meta, pin, input);
        rows.push({ input, pin });
        section.append(row);
      }

      // 子行改了，组头跟着显示组里最大的层级、前景是否全勾
      const syncGroup = () => {
        const values = rows.map(item => Number(item.input.value)).filter(Number.isFinite);
        groupInput.value = values.length ? String(Math.max(...values)) : "";
        const pinned = rows.filter(item => item.pin.checked).length;
        groupFront.checked = pinned === rows.length;
        groupFront.indeterminate = pinned > 0 && pinned < rows.length;
      };
      // 改组头：整组按同一个差值上下挪，组内相对顺序不变
      groupInput.addEventListener("change", () => {
        const next = Number(groupInput.value);
        if (!Number.isFinite(next)) { syncGroup(); return; }
        const values = rows.map(item => Number(item.input.value)).filter(Number.isFinite);
        const delta = next - (values.length ? Math.max(...values) : next);
        for (const item of rows) {
          const value = Number(item.input.value);
          if (Number.isFinite(value)) item.input.value = String(Math.round((value + delta) * 1000) / 1000);
        }
        groupInput.value = String(next);
      });
      groupInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") { event.preventDefault(); groupInput.blur(); }
      });
      groupFront.addEventListener("change", () => {
        for (const item of rows) item.pin.checked = groupFront.checked;
        groupFront.indeterminate = false;
      });
      for (const item of rows) {
        item.input.addEventListener("input", syncGroup);
        item.pin.addEventListener("change", syncGroup);
      }
      syncGroup();
      list.append(section);
    }
    const status = $("part-level-status");
    status.hidden = true;
    status.textContent = "";
    status.removeAttribute("data-state");
  }

  function openPartLevelDialog() {
    const dialog = $("part-level-dialog");
    if (dialog.open) return;
    fillPartLevelDialog();
    dialog.showModal();
  }

  function applyPartLevelDialog() {
    const dialog = $("part-level-dialog"), list = $("part-level-list");
    const levels = new Map(), fronts = new Map();
    for (const row of list.querySelectorAll(".part-level-row")) {
      const raw = row.querySelector(".part-level-input").value.trim();
      const value = Number(raw);
      // 空着或乱填就保持原值，不动它
      if (raw !== "" && Number.isFinite(value)) levels.set(row.dataset.partId, value);
      fronts.set(row.dataset.partId, row.querySelector(".part-level-front").checked);
    }
    dialog.close();
    if (!levels.size && !fronts.size) return;
    change(() => { applyPartLevels(doc(), levels, fronts); }, "已应用层级");
  }

  // 按输入的数值大小重新编成 1..N 的整数，方便看清顺序
  function renumberPartLevelDialog() {
    const rows = [...$("part-level-list").querySelectorAll(".part-level-row")];
    const items = rows.map((row, index) => {
      const input = row.querySelector(".part-level-input");
      return { input, index, value: Number(input.value) };
    });
    items.sort((a, b) => {
      const va = Number.isFinite(a.value) ? a.value : -Infinity, vb = Number.isFinite(b.value) ? b.value : -Infinity;
      // 数值一样时，原来靠下的先编号，保持上下关系不变
      return va === vb ? b.index - a.index : va - vb;
    });
    items.forEach((item, index) => { item.input.value = String(index + 1); });
  }


  $("part-level-close").onclick = () => $("part-level-dialog").close();
  $("part-level-apply").onclick = applyPartLevelDialog;
  $("part-level-normalize").onclick = renumberPartLevelDialog;
  return { open: openPartLevelDialog, fill: fillPartLevelDialog };
}
