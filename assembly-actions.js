// 装配的增删改：新建/导入/删除装配，以及把已有零件归到装配里
import { baseLayerOrder, captureGroup, clamp, clonePartClipboard, createComponent, createId, createTank, importProject, LIMIT, MAX_PROJECT_PARTS, moveGroup, removeComponentMotion, setAssemblyFolder, setComponentParent, tidy } from "./project.js";
import { GIMBAL_ARTWORK_FIELDS } from "./game-modules.js";
import { normalizeAnimation, sequenceSteps } from "./solar-model.js";

export function createAssemblyActions(ctx) {
  // 稳定的依赖直接解构；viewport、selection、assemblyList 是启动后才赋值的，统一走 ctx
  const { doc, renderer, setSelection, options, select, currentComponent, change, catalog, fitIfPartsOutsideView,
    history, $, message } = ctx;

  function componentFromParts(name, parts, source = doc()) {
    const bounds = renderer.bounds({ ...source, parts });
    return createComponent(name, parts.map((part) => part.id),
      bounds ? clamp((bounds.minX + bounds.maxX) / 2, -LIMIT, LIMIT) : 0,
      bounds ? clamp((bounds.minY + bounds.maxY) / 2, -LIMIT, LIMIT) : 0);
  }

  function keepProjectMirrorAxis(component, source) {
    component.symmetry = {
      axisX: tidy((source.symmetry?.axisX ?? 0) - component.x),
      rotation: -component.rotation,
    };
    return component;
  }

  function wrapExistingParts(project) {
    const assigned = new Set((project.components ?? []).flatMap((component) => component.memberIds));
    const loose = project.parts.filter((part) => !assigned.has(part.id));
    if (!loose.length) return;
    const component = componentFromParts(project.name, loose, project);
    (project.components ??= []).push(keepProjectMirrorAxis(component, project));
  }

  function selectComponent(component) {
    setSelection("component", component.id);
    options.tool = "select";
    ctx.viewport.clearMeasure();
  }

  function placeComponents(project, components, previousBounds, localBounds) {
    if (!previousBounds || !localBounds) return;
    const gap = options.snap ? options.step : .25;
    const above = previousBounds.maxY + gap - localBounds.minY;
    const snapped = options.snap ? Math.ceil((above - 1e-8) / gap) * gap : above;
    const below = previousBounds.minY - gap - localBounds.maxY;
    const ids = new Set(components.map(component => component.id));
    const roots = components.filter(component => !ids.has(component.parentId));
    const origins = roots.map(component => captureGroup(project, component));
    const positions = origins.flatMap(origin => [origin.y, ...origin.parts.map(part => part.y),
      ...[...(origin.groups ?? []), ...(origin.components ?? []), ...(origin.hinges ?? [])].map(item => item.y)]);
    const maxY = Math.max(...positions), minY = Math.min(...positions);
    const dy = clamp(maxY + snapped <= LIMIT ? snapped : below, -LIMIT - minY, LIMIT - maxY);
    roots.forEach((component, index) => {
      const origin = origins[index];
      moveGroup(project, component, origin, origin.x, origin.y + dy);
    });
  }

  function addComponent() {
    if (doc().parts.length >= MAX_PROJECT_PARTS) return message(`一个项目最多 ${MAX_PROJECT_PARTS} 个油箱`);
    ctx.viewport.cancel();
    const project = doc(), previous = renderer.bounds(project);
    const center = ctx.viewport.screenCenter();
    const x = currentComponent()?.x ?? (previous ? (previous.minX + previous.maxX) / 2 : center.x);
    let component, tank;
    change(() => {
      wrapExistingParts(project);
      const components = (project.components ??= []);
      let suffix = components.length + 1;
      const partPrefix = (window.sfsDefaultName ? window.sfsDefaultName("part") : "零件 ");
      while (components.some((item) => item.name === partPrefix + suffix)) suffix++;
      tank = createTank(catalog, { name: window.sfsDefaultName ? window.sfsDefaultName("tank1") : "油箱 1",
        x: clamp(x, -LIMIT, LIMIT), y: previous ? 0 : clamp(center.y, -LIMIT, LIMIT) });
      component = componentFromParts(partPrefix + suffix, [tank]);
      project.parts.push(tank);
      components.push(component);
      placeComponents(project, [component], previous, renderer.bounds(tank));
      selectComponent(component);
    }, "已添加装配零件，点选油箱可编辑轮廓和贴花");
    fitIfPartsOutsideView([tank]);
  }

  async function importComponents(files) {
    try {
      const fragments = await Promise.all(files.map(async (file) => {
        const fragment = importProject(JSON.parse(await file.text()), catalog);
        if (!fragment.parts.length) throw new Error(file.name + " 没有油箱");
        await renderer.readyFor(fragment);
        return fragment;
      }));
      const count = fragments.reduce((total, fragment) => total + fragment.parts.length, 0);
      if (doc().parts.length + count > MAX_PROJECT_PARTS) {
        return message(`导入后会超过 ${MAX_PROJECT_PARTS} 个油箱的上限`);
      }
      ctx.viewport.cancel();
      const project = history.snapshot;
      const added = [];
      let withMirrors = false;
      wrapExistingParts(project);
      for (const fragment of fragments) {
        const previous = renderer.bounds(project);
        const cloned = clonePartClipboard(fragment);
        const copiesById = new Map(fragment.parts.map((part, index) => [part.id, cloned.parts[index]]));
        if (fragment.customLayerOrder && !project.customLayerOrder) {
          project.parts = baseLayerOrder(project.parts);
          project.customLayerOrder = true;
        }
        if (project.customLayerOrder) cloned.parts = baseLayerOrder(cloned.parts, fragment.customLayerOrder);
        const originalComponents = fragment.components ?? [];
        const componentIds = new Map(originalComponents.map(component => [component.id, createId()]));
        const components = originalComponents.map(({ memberIds, parentId, folderId, ...source }) => {
          const memberIdMap = new Map(memberIds.map(id => [id, copiesById.get(id).id]));
          const docking = source.gameModules?.docking;
          const edges = source.attachments?.edges ?? [];
          for (const face of [docking?.face, ...(docking?.faces ?? []), ...edges].filter(face => face?.partId)) {
            const original = fragment.parts.find(part => part.id === face.partId);
            const copy = copiesById.get(face.partId);
            const before = face.edge.kind === "panel" ? original.vertices : original.profile;
            const after = face.edge.kind === "panel" ? copy.vertices : copy.profile;
            for (const key of ["from", "to"]) {
              if (face.edge[key]) face.edge[key] = after[before.findIndex(item => item.id === face.edge[key])].id;
            }
            face.partId = copy.id;
          }
          const copiedIds = memberIds.map((id) => {
            copiesById.delete(id);
            return memberIdMap.get(id);
          });
          for (const point of source.gameModules?.engine?.gimbalPoints ?? []) {
            for (const key of GIMBAL_ARTWORK_FIELDS) {
              if (point[key]) point[key] = point[key].map(id => memberIdMap.get(id));
            }
          }
          const contact = source.packGeometry?.recoveryContact;
          if (contact?.role === "hook") contact.trackId = componentIds.get(contact.trackId) ?? contact.trackId;
          return { ...source, id: componentIds.get(source.id), memberIds: copiedIds,
            ...(parentId ? { parentId: componentIds.get(parentId) } : {}) };
        });
        if (copiesById.size) {
          const loose = [...copiesById.values()];
          const component = componentFromParts(fragment.name, loose, { ...fragment, groups: cloned.groups });
          components.push(keepProjectMirrorAxis(component, fragment));
        }
        project.parts.push(...cloned.parts);
        if (cloned.groups?.length) (project.groups ??= []).push(...cloned.groups);
        (project.components ??= []).push(...components);
        if (fragment.animation?.tracks.length) {
          const original = project.animation;
          const remap = id => componentIds.get(id);
          const incoming = fragment.animation.tracks.map(track => ({
            ...track, componentId: remap(track.componentId), parentId: remap(track.parentId) ?? null,
          }));
          const steps = sequenceSteps(fragment.animation).map(step => ({
            ...step, id: createId(), componentId: remap(step.componentId),
          }));
          project.animation = normalizeAnimation({
            duration: original?.duration ?? fragment.animation.duration,
            tracks: [...(original?.tracks ?? []), ...incoming],
            sequence: { steps: [...sequenceSteps(original), ...steps] },
          }, project.components);
        }
        withMirrors ||= cloned.parts.some((part) => part.mirror) || cloned.groups?.some((group) => group.mirror);
        const importedScene = { ...project, parts: cloned.parts, components, groups: cloned.groups };
        placeComponents(project, components, previous, renderer.bounds(importedScene));
        added.push(...cloned.parts);
      }
      change(() => {
        history.replace(project);
        if (withMirrors) options.symmetryGuide = true;
        selectComponent(project.components.at(-1));
      }, "已导入 " + fragments.length + " 个装配零件");
      fitIfPartsOutsideView(added);
    } catch (err) {
      message("无法导入零件：" + err.message);
    }
  }

  async function removeComponent(id) {
    const current = doc();
    const candidate = current.components?.find(component => component.id === id);
    if (!candidate) return;
    const childCount = current.components.filter(component => component.parentId === candidate.id).length;
    if (!await ctx.assemblyList.confirmDelete(candidate, childCount) || doc() !== current) return;
    ctx.viewport.cancel();
    const project = history.snapshot;
    const component = project.components?.find(item => item.id === id);
    if (!component) return;
    const members = new Set(component.memberIds);
    project.parts = project.parts.filter(part => !members.has(part.id));
    const groups = (project.groups ?? []).filter(group => !members.has(group.memberIds[0]));
    if (groups.length) project.groups = groups;
    else delete project.groups;
    project.components = project.components.filter(item => item !== component);
    const children = project.components.filter(item => item.parentId === component.id);
    for (const child of children) delete child.parentId;
    removeComponentMotion(project, component.id);
    for (const child of children) {
      setComponentParent(project, child.id, component.parentId ?? null);
      if (component.folderId) setAssemblyFolder(project, child.id, component.folderId);
    }

    const next = project.components.find(item => item.id === component.parentId) ?? project.components[0];
    if (!next) delete project.components;
    const changeSelection = currentComponent()?.id === id || !ctx.selection;
    change(() => {
      history.replace(project);
      if (!changeSelection) return;
      if (next) selectComponent(next);
      else setSelection("part", project.parts[0]?.id);
    }, "已删除装配零件，可撤销");
  }


  return { componentFromParts, keepProjectMirrorAxis, wrapExistingParts, selectComponent, placeComponents,
    addComponent, importComponents, removeComponent };
}
