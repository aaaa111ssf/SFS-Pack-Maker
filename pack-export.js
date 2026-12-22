// 打包与导出：把工程画成贴图、组装成游戏零件、交给浏览器里的导出引擎打包
import { animatedComponentOwners, createId, effectiveAnimation, isFairingArtwork, layeredParts, markedFairingIds, partInstances, resolveAttachmentEdges, resolveDockingFaces } from "./project.js";
import { activationToWorld, contourEdgeKey, DEFAULT_GIMBAL_ANGLE, gimbalArtworkOwners, gimbalArtworkRefs, gimbalInstanceKey, isInteractiveModule, MAX_ATTACHMENT_ITEMS, moduleActivationMode, toComponentWorld } from "./game-modules.js";
import { bakeAnimation, mirrorHingeFrame, normalizeAnimation, resolveSequence, sequenceSteps, trackSpriteRotation } from "./solar-model.js";
import { extrusionEdges } from "./solar-extrusion.js";

export function createPackExport(ctx) {
  // 稳定的依赖直接解构；viewport、exportingGamePack 会在启动过程中被赋值，统一走 ctx 取最新值
  const { renderer, doc, activeComponent, refresh, componentProject, trackArtwork, activationSpec, activationMirrors,
    solarComponentFamily, scopedAnimation, componentDescription, partMassDensity, noCollisionMember, keepProjectMirrorAxis,
    rasterFits, fitExportDensity, packDensityNotice, PACK_PART_PIXEL_LIMIT, MIN_DOCKING_WIDTH, RECOVERY_GANTRY_SORT,
    $, message } = ctx;

  async function renderSolarAssets(project, density = 64, includeBody = true, includeHinges = false,
    gimbalPoints, separateFairing = false, foregroundPartIds, { fitDensity = false, splitBodyLayers = false } = {}) {
    const motions = project.animation?.tracks ?? [];
    const components = project.components ?? [];
    const byId = new Map(components.map(component => [component.id, component]));
    const owners = animatedComponentOwners(project);
    const followers = new Map(motions.map(track => [track.componentId, []]));
    for (const component of components) followers.get(owners.get(component.id))?.push(component);
    const dynamicParts = new Set(components.filter(component => owners.has(component.id))
      .flatMap(component => component.memberIds));
    const staticParts = project.parts.filter((part) => !dynamicParts.has(part.id));
    const fairingIds = markedFairingIds(project);
    const forcedForeground = foregroundPartIds && new Set(foregroundPartIds);
    const isFairing = part => !forcedForeground?.has(part.id) && isFairingArtwork(part, fairingIds);
    const fairings = separateFairing ? staticParts.filter(isFairing) : [];
    const gimballedParts = new Set(gimbalPoints?.flatMap(point => gimbalArtworkRefs(point).map(({ id }) => id)));
    const orderedStaticParts = !forcedForeground && fairings.length ? layeredParts(staticParts, project.customLayerOrder) : [];
    const lastFairing = orderedStaticParts.findLastIndex(isFairing);
    const foreground = forcedForeground ? staticParts.filter(part => forcedForeground.has(part.id))
      : orderedStaticParts.slice(lastFairing + 1).filter(part => part.front === true && !gimballedParts.has(part.id));
    const separateIds = new Set([...fairings, ...foreground].map(part => part.id));
    const body = {
      ...project, parts: staticParts.filter(part => !separateIds.has(part.id)),
      fairingRoleIds: fairingIds,
      components: components.filter(component => !owners.has(component.id)),
      groups: (project.groups ?? []).filter((group) => !dynamicParts.has(group.memberIds[0])),
    };

    const plans = [];
    function planArtwork(subject, hinge, includeHinge = false, fairingsBehind = false) {
      let b = renderer.bounds(subject);
      if (!b) return null;
      const angle = hinge ? trackSpriteRotation(hinge) * Math.PI / 180 : 0;
      if (angle) {
        const c = Math.cos(angle), s = Math.sin(angle);
        const corners = [b.minX, b.maxX].flatMap(x => [b.minY, b.maxY].map(y => [
          hinge.x + (x - hinge.x) * c - (y - hinge.y) * s,
          hinge.y + (x - hinge.x) * s + (y - hinge.y) * c,
        ]));
        const xs = corners.map(point => point[0]), ys = corners.map(point => point[1]);
        b = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
      }
      const pivot = includeHinge ? hinge : undefined;
      const plan = {
        subject, angle, hinge, fairingsBehind,
        minX: Math.min(b.minX, pivot?.x ?? b.minX), minY: Math.min(b.minY, pivot?.y ?? b.minY),
        maxX: Math.max(b.maxX, pivot?.x ?? b.maxX), maxY: Math.max(b.maxY, pivot?.y ?? b.maxY),
      };
      plans.push(plan);
      return plan;
    }

    function layout(plan, pixelsPerMeter) {
      const left = Math.floor(plan.minX * pixelsPerMeter) - 1;
      const bottom = Math.floor(plan.minY * pixelsPerMeter) - 1;
      const right = Math.ceil(plan.maxX * pixelsPerMeter) + 1;
      const top = Math.ceil(plan.maxY * pixelsPerMeter) + 1;
      return { left, bottom, right, top, width: right - left, height: top - bottom };
    }

    async function draw(plan) {
      const { subject, angle, hinge, fairingsBehind } = plan;
      const { left, bottom, right, top, width, height } = layout(plan, density);
      await renderer.readyFor(subject);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法创建贴图画布");
      if (angle) {
        // SFS scales sprite-local X. The pre-rotated sprite uses it as the fold normal.
        const x = hinge.x * density - left, y = top - hinge.y * density;
        context.translate(x, y);
        context.rotate(-angle);
        context.translate(-x, -y);
      }
      renderer.draw(context, subject, {
        originX: -left, originY: top, scale: density, rasterDensity: density, export: true, fairingsBehind,
      });
      return { canvas, bounds: {
        minX: left / density, minY: bottom / density, maxX: right / density, maxY: top / density,
      } };
    }

    const artworkOwners = gimbalArtworkOwners(gimbalPoints);
    const gimbalLayers = [];
    const bodyLayerPlans = [];
    let staticArt = null;
    if (includeBody && !artworkOwners.size && splitBodyLayers &&
        body.parts.some(part => Number.isFinite(part.layer))) {
      // 按层级把静态零件拆成多张贴图，每张单独排序，跨装配也能按层级遮挡
      const groups = new Map();
      for (const part of body.parts) {
        const level = Number.isFinite(part.layer) ? Math.max(-128, Math.min(128, Math.round(part.layer))) : 1;
        if (!groups.has(level)) groups.set(level, []);
        groups.get(level).push(part);
      }
      for (const [level, parts] of groups) {
        const plan = planArtwork({ ...body, parts });
        if (plan) bodyLayerPlans.push({ plan, layer: level });
      }
    } else if (includeBody && artworkOwners.size) {
      const ordered = partInstances(body);
      const included = new Set(ordered.map(gimbalInstanceKey));
      if ([...artworkOwners.keys()].some(key => !included.has(key))) {
        throw new Error("同一图形无法同时绑定喷口偏转和太阳翼铰链");
      }
      const runs = [];
      for (const part of ordered) {
        const pointIndex = artworkOwners.get(gimbalInstanceKey(part)) ?? null;
        if (runs.at(-1)?.pointIndex !== pointIndex) runs.push({ pointIndex, parts: [] });
        runs.at(-1).parts.push(part);
      }
      for (const { pointIndex, parts } of runs) {
        const plan = planArtwork({ ...body, parts, resolvedInstances: true });
        if (plan) gimbalLayers.push({ pointIndex, plan });
      }
    } else if (includeBody) {
      staticArt = planArtwork(body);
    }
    const tracks = [];
    for (const track of motions) {
      const component = byId.get(track.componentId);
      const members = component && componentProject(project, component, followers.get(component.id));
      if (!members?.parts.length) throw new Error("每块活动翼板至少需要一个油箱");
      for (const { subject, hinge, name, mirrorAxis } of trackArtwork(members, component, track)) {
        const plan = planArtwork(subject, hinge, includeHinges);
        if (plan) tracks.push({ plan, componentId: component.id, name, hinge, mirrorAxis });
      }
    }
    let fairingArtwork;
    if (includeBody && fairings.length) {
      const subject = { ...body, parts: fairings };
      fairingArtwork = {
        exterior: planArtwork(subject),
        interior: planArtwork(subject, undefined, false, true),
      };
    }
    const foregroundArt = includeBody && foreground.length ? planArtwork({ ...body, parts: foreground }) : null;
    function fits(candidate) {
      let usedPixels = 0;
      return plans.every(plan => {
        const size = layout(plan, candidate);
        usedPixels += size.width * size.height;
        return rasterFits(size) && usedPixels <= PACK_PART_PIXEL_LIMIT;
      });
    }
    density = fitDensity ? fitExportDensity(density, fits) : (fits(density) ? density : 0);
    if (!density) throw new Error("零件贴图超出可导出范围");

    const rendered = new Map();
    for (const plan of plans) rendered.set(plan, await draw(plan));
    const complete = ({ plan, ...metadata }) => ({ ...rendered.get(plan), ...metadata });
    return {
      pixelsPerMeter: density,
      body: rendered.get(staticArt) ?? null,
      bodyLayers: bodyLayerPlans.map(complete),
      tracks: tracks.map(complete),
      gimbalLayers: gimbalLayers.map(complete),
      ...(fairingArtwork ? { fairingArtwork: {
        exterior: rendered.get(fairingArtwork.exterior),
        interior: rendered.get(fairingArtwork.interior),
      } } : {}),
      foregroundArt: rendered.get(foregroundArt) ?? null,
    };
  }

  // 分层后没有整图，用各层包围盒的中心当零件原点，保证游戏里位置不变
  function combinedBoundsCenter(layers) {
    const bounds = layers.map(layer => layer.bounds);
    const minX = Math.min(...bounds.map(b => b.minX)), maxX = Math.max(...bounds.map(b => b.maxX));
    const minY = Math.min(...bounds.map(b => b.minY)), maxY = Math.max(...bounds.map(b => b.maxY));
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  }

  async function packArtwork(project, animation, pixelsPerMeter, includeBody, gimbalPoints, separateFairing = false,
    foregroundPartIds, motionControls = [], splitBodyLayers = false) {
    const art = await renderSolarAssets(project, pixelsPerMeter, includeBody, true, gimbalPoints, separateFairing,
      foregroundPartIds, { fitDensity: true, splitBodyLayers });
    const record = ({ canvas, bounds }) => ({ image: canvas.toDataURL("image/png"), bounds });
    const poses = animation && bakeAnimation(animation);
    const authoredTracks = new Map(animation?.tracks.map(track => [track.componentId, track]));
    for (const control of motionControls) {
      for (const [trackId, frames] of bakeAnimation(control.animation)) poses.set(trackId, frames);
    }
    return {
      pixelsPerMeter: art.pixelsPerMeter,
      body: art.body && record(art.body),
      ...(art.bodyLayers?.length ? { bodyLayers: art.bodyLayers.map(layer => ({ ...record(layer), layer: layer.layer })) } : {}),
      ...(art.bodyLayers?.length ? { origin: combinedBoundsCenter(art.bodyLayers) } : {}),
      ...(art.foregroundArt ? { foregroundArtwork: record(art.foregroundArt) } : {}),
      ...(art.fairingArtwork ? { fairingArtwork: {
        exterior: record(art.fairingArtwork.exterior), interior: record(art.fairingArtwork.interior),
      } } : {}),
      ...(art.gimbalLayers.length ? { gimbalArtworkLayers: art.gimbalLayers.map(layer =>
        ({ pointIndex: layer.pointIndex, ...record(layer) })) } : {}),
      ...(motionControls.length ? { motionControls: motionControls.map(({ id, name, animation, zones }) => ({
        id, name, zones, duration: animation.duration, trackIndices: art.tracks.flatMap(({ componentId }, index) =>
          animation.tracks.some(track => track.componentId === componentId) ? [index] : []),
      })) } : {}),
      tracks: art.tracks.map((item) => {
        const track = authoredTracks.get(item.componentId);
        const frames = poses.get(track.componentId);
        const { hinge, mirrorAxis } = item;
        const sideAngle = hinge.hingeType === "fold" ? 0 : hinge.axisAngle;
        const sideFaces = track.extrusion ? extrusionEdges(item, hinge.extrusionSide, sideAngle).map(edge => ({
          x0: edge.x0 - hinge.x, y0: edge.y0 - hinge.y, x1: edge.x1 - hinge.x, y1: edge.y1 - hinge.y,
          color: edge.color,
        })) : [];
        return { ...record(item), name: item.name, hinge: { x: hinge.x, y: hinge.y },
          ...(sideFaces.length ? { sideFaces } : {}),
          frames: mirrorAxis ? frames.map(frame => mirrorHingeFrame(frame, track, hinge, mirrorAxis)) : frames };
      }),
    };
  }

  async function exportSolarPack(current, { includeBody = false } = {}) {
    const project = structuredClone(current);
    const authored = effectiveAnimation(project, normalizeAnimation(project.animation, project.components ?? []));
    if (!sequenceSteps(authored).length) throw new Error("请先设置至少一个执行步骤");
    const animation = resolveSequence(authored);
    const pixelsPerMeter = Number($("export-density").value);
    const solar = project.components?.find(component => !component.parentId && component.gameModules?.solar);
    const art = await packArtwork(project, animation, pixelsPerMeter, includeBody, undefined, Boolean(solar));
    if (solar) {
      return requestNativePack({
        format: "sfs-assembly-parts-v1", name: project.name, pixelsPerMeter: art.pixelsPerMeter,
        parts: [{ id: solar.id, name: project.name, ...art, duration: animation.duration,
          activation: { solar: activationSpec(solar, "solar", solar.gameModules.solar, activationMirrors(project)) } }],
      });
    }
    return requestNativePack({
      format: "sfs-solar-animation-v1", name: project.name, duration: animation.duration,
      ...art,
    });
  }

  function auxiliaryDockingPart(component, face, index, density) {
    const half = face.width / 2;
    const depth = .1;
    const rear = { start: { x: -half, y: 0 }, end: { x: half, y: 0 } };
    const front = { start: { x: -half, y: depth }, end: { x: half, y: depth }, normal: { x: 0, y: 1 } };
    const collision = [rear.start, rear.end, front.end, front.start];
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(face.width * density);
    canvas.height = Math.ceil(depth * density);
    const ctx = canvas.getContext("2d");
    const finish = ctx.createLinearGradient(0, 0, canvas.width, 0);
    finish.addColorStop(0, "#5d6872");
    finish.addColorStop(.45, "#d9e2e8");
    finish.addColorStop(1, "#5d6872");
    ctx.fillStyle = finish;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return {
      id: component.id + ":dock:" + contourEdgeKey(face.ref),
      name: component.name + " · 对接口 " + index,
      pixelsPerMeter: density, mass: .01,
      body: { image: canvas.toDataURL("image/png"), bounds: { minX: -half, minY: 0, maxX: half, maxY: depth } },
      systems: { docking: { edge: front } },
      attachments: { snaps: [{ x: 0, y: 0 }], edges: [rear] },
      activation: { docking: [collision] },
      collision,
    };
  }

  async function buildAssemblyPackParts(source, component, pixelsPerMeter, family) {
    const modules = component.gameModules ?? {};
    if (modules.escapeTower && ![modules.escapeTower, modules.separator].every(module =>
      module?.activation?.length && moduleActivationMode(module) === "custom")) {
      throw new Error("请分别框选逃逸点火区和塔底分离区");
    }
    family ??= modules.solar ? solarComponentFamily(source, component) : [component];
    const project = componentProject(source, component, family);
    if (!project.parts.length) throw new Error("请先为这个装配零件添加油箱");
    const systems = {}, activation = {};
    const mirrors = activationMirrors(project);
    const dockingFaces = resolveDockingFaces(project, component);
    for (const [kind, module] of Object.entries(modules)) {
      const { activation: _closed, activationOpen: _open, activationAreas: _areas, activationAreaMirrors: _mirrors,
        activationMode: _mode, ...parameters } = module;
      if (kind === "heatShield") systems[kind] = { heatTolerance: parameters.tolerance };
      else if (kind === "docking") {
        const face = dockingFaces[0];
        if (!face) throw new Error("请先为对接模块选择一条对接边");
        if (face.width < MIN_DOCKING_WIDTH - 1e-8) throw new Error("对接边至少需要 0.05 m");
        const { start, end, normal } = face;
        systems[kind] = { edge: { start, end, normal } };
      } else if (kind === "engine") {
        const { gimbalAngle, gimbalPoints, activationGroups, ...engine } = parameters;
        if (engine.mount) engine.mount = toComponentWorld(component, engine.mount);
        if (gimbalPoints?.length) {
          engine.gimbal = {
            maxAngle: gimbalAngle ?? DEFAULT_GIMBAL_ANGLE,
            points: gimbalPoints.map(point => {
              const pivot = toComponentWorld(component, point);
              const exit = point.exit && toComponentWorld(component, point.exit);
              return { ...pivot, ...(exit ? { exitX: exit.x, exitY: exit.y } : {}),
                ...(point.width !== undefined ? { width: point.width } : {}) };
            }),
          };
        }
        if (activationGroups?.length) {
          const count = gimbalPoints?.length ?? 0;
          const assigned = activationGroups.reduce((total, group) => total + group.pointIndices.length, 0);
          if (assigned !== count) throw new Error("请先为每个喷口分配发动机组");
          engine.groups = activationGroups.map(({ id, name, pointIndices, zones }) => {
            if (!pointIndices.length || !zones.length) throw new Error(`请为「${name}」分配喷口并框选激活区`);
            return { id, name, pointIndices, thrust: engine.thrust * pointIndices.length / count,
              activation: zones.map(points => activationToWorld(component, points)) };
          });
        }
        systems[kind] = engine;
      } else if (kind === "parachute") {
        systems[kind] = { ...parameters,
          ...(parameters.position ? { position: toComponentWorld(component, parameters.position) } : {}) };
      } else if (kind === "rcs" && parameters.nozzles) {
        systems[kind] = { ...parameters, nozzles: parameters.nozzles.map(nozzle => {
          const direction = toComponentWorld(component, { x: nozzle.dx, y: nozzle.dy });
          return { ...nozzle, ...toComponentWorld(component, nozzle),
            dx: direction.x - component.x, dy: direction.y - component.y };
        }) };
      } else if (kind === "escapeTower") {
        const { position, exhausts, ...escape } = parameters;
        systems[kind] = { ...escape,
          ...(position ? { position: toComponentWorld(component, position) } : {}),
          ...(exhausts ? { exhausts: exhausts.map(nozzle => ({ ...nozzle, ...toComponentWorld(component, nozzle),
            angle: (nozzle.angle ?? 0) + component.rotation })) } : {}) };
      } else if (kind === "separator" && parameters.position) {
        systems[kind] = { ...parameters, position: toComponentWorld(component, parameters.position) };
      } else if (kind === "fairing") {
        if (module.jettison) systems.fairing = {};
      } else if (kind !== "solar") systems[kind] = parameters;
      if (isInteractiveModule(kind, module) && !(kind === "engine" && module.activationGroups?.length)) {
        const spec = activationSpec(component, kind, module, mirrors);
        if (spec) activation[kind] = spec;
      }
    }
    const { origin, collision, collisionPieces, recoveryContact, foregroundSort, foregroundPartIds, motionControls: controls,
      ...geometry } = component.packGeometry ?? {};
    let animation;
    let motionControls;
    project.animation = scopedAnimation(source, family);
    if (modules.solar || project.animation?.tracks.length) {
      const authored = effectiveAnimation(project, project.animation);
      if (!sequenceSteps(authored).length) throw new Error("请先设置太阳翼铰链和执行步骤");
      animation = resolveSequence(authored);
      if (controls?.length) {
        motionControls = controls.map(({ id, name, trackIds, zones }) => {
          const scope = scopedAnimation({ ...project, animation: authored }, trackIds.map(id => ({ id })));
          if (!scope || scope.tracks.length !== trackIds.length || !sequenceSteps(scope).length) {
            throw new Error(`「${name}」缺少已配置执行步骤的动画轨道`);
          }
          return { id, name, animation: resolveSequence(scope),
            zones: zones.map(points => activationToWorld(component, points)) };
        });
        delete activation.solar;
      }
    }
    const attachments = component.attachments || dockingFaces.length > 1 ? {
      snaps: (component.attachments?.snaps ?? []).map(point => toComponentWorld(component, point)),
      edges: resolveAttachmentEdges(project, component).filter(Boolean).map(({ start, end, normal, nativeWithoutNormal }) =>
        ({ start, end, ...(nativeWithoutNormal ? {} : { normal }) })),
    } : undefined;
    for (const { start, end } of dockingFaces.slice(1)) {
      const center = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      if (attachments.snaps.some(({ x, y }) => Math.hypot(x - center.x, y - center.y) <= .001)) continue;
      if (attachments.snaps.length >= MAX_ATTACHMENT_ITEMS) throw new Error("安装附加对接口需要可用的吸附点");
      attachments.snaps.push(center);
    }
    const recovery = source.recoveryCable;
    const gantry = component.id === recovery?.shipComponentId &&
      family.find(item => item.id === recovery.cableComponentId);
    const foregroundParts = foregroundSort === undefined ? gantry?.memberIds
      : foregroundPartIds ?? project.parts.map(part => part.id);
    const art = await packArtwork(project, animation, pixelsPerMeter, true, modules.engine?.gimbalPoints, true,
      foregroundParts, motionControls, true);
    if (systems.fairing && (!art.fairingArtwork || art.body || art.foregroundArtwork || art.tracks.length ||
        Object.keys(modules).length > 1)) {
      throw new Error("点击抛离需要独立的整流罩装配，请把罩内零件和其他游戏功能放在各自的装配中");
    }
    // 分层贴图按每个小零件层级单独排序；没分层的装配仍用最高层级作为整体顺序
    const memberLayers = project.parts.map(part => (Number.isFinite(part.layer) ? part.layer : null))
      .filter(value => value !== null);
    const layerSort = !art.bodyLayers?.length && memberLayers.length
      ? Math.max(0, Math.min(120, Math.round(Math.max(...memberLayers) - 1))) : undefined;
    const bodySort = modules.separator && project.parts.every(part => part.front === true) ? 2
      : geometry.bodySort ?? layerSort;
    const worldPolygon = points => points.map(point => toComponentWorld(component, point));
    let contact;
    if (recoveryContact) {
      const { role, trackId, boxes, mountOnly } = recoveryContact;
      contact = { role, boxes: boxes.map(box => ({ ...toComponentWorld(component, box),
        width: box.width, height: box.height, rotation: component.rotation })),
        ...(mountOnly ? { mountOnly } : {}) };
      if (role === "hook") {
        const control = motionControls?.find(group => group.animation.tracks.some(item => item.componentId === trackId));
        const track = (control?.animation ?? animation)?.tracks.find(item => item.componentId === trackId);
        const deployed = track?.keys.at(-1);
        const motionKey = track?.keys.findLast(key => ["x", "y", "rotation", "scaleX", "visible"]
          .some(field => key[field] !== deployed[field]));
        if (!deployed?.visible || !motionKey) throw new Error("挂索碰撞需要一段抓钩展开动画");
        contact.deployAt = track.keys[track.keys.indexOf(motionKey) + 1].t;
        if (control) contact.motionControlId = control.id;
      }
    }
    const body = { id: component.id, name: project.name, description: componentDescription(component, project),
      ...partMassDensity(component, project), ...(component.cost > 0 ? { cost: component.cost } : {}),
      ...(component.centerOfMass ? { centerOfMass: toComponentWorld(component, component.centerOfMass) } : {}),
      ...(noCollisionMember(project, component) ? { noCollision: true } : {}),
      ...art, systems, activation,
        ...(art.foregroundArtwork && (foregroundSort !== undefined || gantry)
          ? { foregroundSort: foregroundSort ?? RECOVERY_GANTRY_SORT } : {}),
        ...(bodySort === undefined ? {} : { bodySort }),
        ...geometry,
        ...(origin ? { origin: toComponentWorld(component, origin) } : {}),
        ...(collision ? { collision: worldPolygon(collision) } : {}),
        ...(collisionPieces ? { collisionPieces: collisionPieces.map(worldPolygon) } : {}),
        ...(contact ? { recoveryContact: contact } : {}),
        ...(attachments ? { attachments } : {}),
        ...(animation ? { duration: animation.duration } : {}) };
    return [body, ...dockingFaces.slice(1).map((face, index) =>
      auxiliaryDockingPart(component, face, index + 2, pixelsPerMeter))];
  }

  function packScopes(source) {
    const components = source.components ?? [];
    const byId = new Map(components.map(component => [component.id, component]));
    const trackRoots = new Map();
    for (const { componentId } of source.animation?.tracks ?? []) {
      let root = byId.get(componentId);
      while (root?.parentId && !root.gameModules?.solar && byId.has(root.parentId)) root = byId.get(root.parentId);
      if (root) trackRoots.set(componentId, root.id);
    }
    const rootIds = new Set(trackRoots.values());
    const owners = animatedComponentOwners(source);
    const recovery = source.recoveryCable;
    const recoveryShipId = byId.get(recovery?.cableComponentId)?.parentId === recovery?.shipComponentId
      && byId.has(recovery?.shipComponentId) ? recovery.shipComponentId : undefined;
    const scopes = new Map();
    const byMember = new Map();
    for (const item of components) {
      const id = recoveryShipId && item.id === recovery.cableComponentId ? recoveryShipId :
        rootIds.has(item.id) ? item.id : trackRoots.get(owners.get(item.id)) ?? item.id;
      const scope = scopes.get(id) ?? { component: byId.get(id), family: [] };
      scope.family.push(item);
      scopes.set(id, scope);
      byMember.set(item.id, scope);
    }
    const assigned = new Set(components.flatMap(component => component.memberIds));
    const loose = source.parts.filter(part => !assigned.has(part.id));
    if (loose.length) {
      let id = "editor-loose-artwork";
      while (byId.has(id)) id += "-";
      const component = keepProjectMirrorAxis({ id, name: scopes.size ? "未编组零件" : source.name,
        x: 0, y: 0, rotation: 0, memberIds: loose.map(part => part.id) }, source);
      scopes.set(id, { component, family: [component] });
    }
    return { scopes: [...scopes.values()].filter(({ family }) => family.some(component => component.memberIds.length)), byMember };
  }

  async function buildScopedPack(selectedId) {
    ctx.viewport.cancel();
    const source = structuredClone(doc());
    const { scopes, byMember } = packScopes(source);
    const targets = selectedId ? scopes.filter(scope => scope === byMember.get(selectedId)) : scopes;
    if (!targets.length) throw new Error("当前范围没有可打包的零件。");
    const pixelsPerMeter = Number($("export-density").value);
    const authored = effectiveAnimation(source);
    const parts = [];
    for (const { component, family } of targets) {
      try {
        const configuredChild = family.find(item => item !== component && Object.keys(item.gameModules ?? {}).length);
        if (configuredChild) throw new Error(`活动子零件「${configuredChild.name}」带有独立游戏功能，请将它设为独立装配。`);
        const crossAssemblyHinge = authored?.tracks.find(track => track.parentId &&
          byMember.get(track.componentId)?.component === component && byMember.get(track.parentId)?.component !== component);
        if (crossAssemblyHinge) throw new Error("存在跨装配的父铰链，请把相关铰链移到同一个动画装配。");
        parts.push(...await buildAssemblyPackParts(source, component, pixelsPerMeter, family));
      } catch (error) {
        throw new Error(`「${component.name}」 ${error.message}`);
      }
    }
    return { format: "sfs-assembly-parts-v1", name: selectedId ? targets[0].component.name : source.name,
      pixelsPerMeter, parts };
  }

  async function exportGamePack() {
    const current = activeComponent();
    if (!current || ctx.exportingGamePack) return;
    ctx.exportingGamePack = true;
    try {
      ctx.viewport.cancel();
      const source = structuredClone(doc());
      const component = source.components.find(item => item.id === current.id);
      const pixelsPerMeter = Number($("export-density").value);
      const parts = await buildAssemblyPackParts(source, component, pixelsPerMeter);
      const payload = { format: "sfs-assembly-parts-v1", projectId: source.projectId,
        name: parts[0].name, pixelsPerMeter, parts };
      const notice = packDensityNotice(payload);
      const detail = await requestNativePack(payload);
      if (detail) message(notice ? detail + " · " + notice : detail);
    } catch (error) {
      message("导出失败 · " + error.message);
    } finally {
      ctx.exportingGamePack = false;
      refresh();
    }
  }

  function requestNativePack(payload) {
    const native = window.chrome?.webview;
    if (!native) throw new Error("请用 Qt 桌面版导出 SFS 零件包");
    const id = createId();
    return new Promise((resolve, reject) => {
      const receive = ({ data }) => {
        if (data?.type !== "solar-pack-result" || data.id !== id) return;
        native.removeEventListener("message", receive);
        if (data.ok || data.canceled) resolve(data.canceled ? null : data.message);
        else reject(new Error(data.message || "SFS 打包失败"));
      };
      native.addEventListener("message", receive);
      try {
        native.postMessage({ type: "export-solar-pack", id, payload });
      } catch (error) {
        native.removeEventListener("message", receive);
        reject(error);
      }
    });
  }


  return { renderSolarAssets, packArtwork, exportSolarPack, auxiliaryDockingPart, buildAssemblyPackParts,
    packScopes, buildScopedPack, exportGamePack, requestNativePack };
}
