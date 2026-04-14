import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";
import { createInput } from "./input.js?v=lite009";
import { createSimpleWorld } from "./simpleWorld.js?v=lite074";

const viewport = document.querySelector("#viewport");
const loading = document.querySelector("#loading");
const helpCard = document.querySelector(".help-card");
const crosshair = document.querySelector("#crosshair");
const underwaterOverlay = document.querySelector("#underwater-overlay");
const hotbar = document.querySelector("#hotbar");
const inventoryOverlay = document.querySelector("#inventory-overlay");
const inventoryCloseButton = document.querySelector("#inventory-close");
const inventoryGrid = document.querySelector("#inventory-grid");
const inventoryHotbar = document.querySelector("#inventory-hotbar");
const creativePalette = document.querySelector("#creative-palette");
const craftingGrid = document.querySelector("#crafting-grid");
const craftingOutput = document.querySelector("#crafting-output");
const furnaceInput = document.querySelector("#furnace-input");
const furnaceFuel = document.querySelector("#furnace-fuel");
const furnaceOutput = document.querySelector("#furnace-output");
const targetReadout = document.querySelector("#target-readout");
const selectedBlockReadout = document.querySelector("#selected-block");
const healthBar = document.querySelector("#health-bar");
const hungerBar = document.querySelector("#hunger-bar");
const timePauseButton = document.querySelector("#time-pause");
const timeDayButton = document.querySelector("#time-day");
const timeNightButton = document.querySelector("#time-night");
const renderDistanceSlider = document.querySelector("#render-distance");
const renderDistanceValue = document.querySelector("#render-distance-value");
const modeToggleButton = document.querySelector("#mode-toggle");
const shadowToggleButton = document.querySelector("#shadow-toggle");

const PLAYER_STATE_KEY = "voxel-lite-player-v1";
const INVENTORY_STATE_KEY = "voxel-lite-inventory-v1";
const INVENTORY_SIZE = 36;
const HOTBAR_SIZE = 6;
const BLOCK_REGISTRY = {
  1: { name: "Grass" },
  2: { name: "Dirt" },
  3: { name: "Stone" },
  4: { name: "Sand" },
  5: { name: "Log" },
  6: { name: "Leaves" },
  7: { name: "Water" },
  8: { name: "Iron Ore" },
  9: { name: "Crafting Table" },
  10: { name: "Furnace" },
  11: { name: "Planks" },
  12: { name: "Iron Ingot" },
  13: { name: "Bucket" },
  14: { name: "Water Bucket" },
  15: { name: "Raw Meat" },
  16: { name: "Cooked Meat" },
};

window.addEventListener("error", (event) => {
  if (loading) {
    loading.textContent = `Boot error: ${event.message}`;
    loading.style.opacity = "1";
  }
});

window.addEventListener("unhandledrejection", (event) => {
  if (loading) {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
    loading.textContent = `Boot error: ${reason}`;
    loading.style.opacity = "1";
  }
});

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.domElement.tabIndex = 0;
renderer.domElement.classList.add("sandbox-canvas");
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87bfee);
scene.fog = new THREE.Fog(0x87bfee, 32, 120);

const camera = new THREE.PerspectiveCamera(70, viewport.clientWidth / viewport.clientHeight, 0.1, 200);
const input = createInput();
const world = createSimpleWorld(scene);

let pointerLocked = false;
let yaw = 0;
let pitch = 0;
let selectedSlot = 0;
let primaryHeld = false;
let secondaryHeld = false;
let placeQueued = false;
let breakCooldown = 0;
let placeCooldown = 0;
let activeHit = null;
let breakTarget = null;
let breakProgress = 0;
let breakDuration = 0;
let buildStampRendered = false;
let mouseDebugCounter = 0;
let looking = false;
let lastPointerX = 0;
let lastPointerY = 0;
let creativeMode = false;
let saveTimer = 0;
let fpsSmoothed = 60;
let perfMode = "balanced";
let lastSpaceTapAt = 0;
let timePaused = false;
let inventoryOpen = false;
let shadowsEnabled = true;
let craftingMode = "player";
let craftingPatternSize = 2;
let furnaceProgress = 0;
let furnaceBurnTime = 0;
let hunger = 10;
let hungerCooldown = 0;
const itemDrops = [];
const mobs = [];

const clock = new THREE.Clock();
const eye = new THREE.Vector3();
const look = new THREE.Vector3();
const targetOutline = createTargetOutline();
const targetFill = createTargetFill();
const targetCrack = createTargetCrack();
scene.add(targetOutline);
scene.add(targetFill);
scene.add(targetCrack);
const dragGhost = createDragGhost();
const inventory = createInitialInventory();
let survivalInventorySnapshot = cloneInventory(inventory);
let creativeInventorySnapshot = cloneInventory(inventory);
let draggedStack = null;
let dragSourceIndex = -1;
let dragPointerId = null;
const craftingSlots = Array.from({ length: 9 }, () => null);
const furnaceSlots = [null, null, null];

const slotKeyMap = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9"];

canvasSetup();
loadPlayerState();
world.setPerformanceProfile?.(perfMode);
applyGameMode(creativeMode);
world.setTimePaused?.(timePaused);
spawnAmbientMobs();
initRenderDistanceControl();
initModeToggleControl();
initShadowToggleControl();
initTimeControls();
initCraftingControls();
renderInventoryOverlay();
renderHotbar();
setInventoryOpen(false);
setHelpStatus("Hold left mouse and drag");
setWorldStatus("Target: none");
  setBuildStamp("Lite Build 6");
loading.textContent = "Ready";
loading.style.opacity = "0";

animate();

function canvasSetup() {
  renderer.domElement.addEventListener("click", () => {
    renderer.domElement.requestPointerLock?.();
    if (!document.pointerLockElement) {
      pointerLocked = true;
      renderer.domElement.classList.add("is-pointer-locked");
      crosshair?.classList.add("visible");
      setHelpStatus("Cursor hidden (Esc to show)");
    }
  });
  renderer.domElement.style.touchAction = "none";
  renderer.domElement.addEventListener("contextmenu", (event) => event.preventDefault());
  renderer.domElement.addEventListener("pointerenter", (event) => {
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
  });
  renderer.domElement.addEventListener("pointerdown", (event) => {
    if (inventoryOpen && event.button === 0) return;
    try {
      renderer.domElement.setPointerCapture?.(event.pointerId);
    } catch {
      // Some browsers throw here if capture is unavailable; the rest of the input path still works.
    }
    // Left mouse controls look/mine; right mouse is dedicated to building.
    if (!pointerLocked) {
      looking = event.button === 0;
    }
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    if (event.button === 0) {
      primaryHeld = true;
    }
    if (event.button === 2) {
      secondaryHeld = true;
      placeQueued = true;
    }
  });
  renderer.domElement.addEventListener("mousedown", (event) => {
    // Pointer lock can skip pointerdown in some browsers; keep mouse events as reliable fallback.
    if (inventoryOpen && event.button === 0) return;
    if (event.button === 0) primaryHeld = true;
    if (event.button === 2) {
      secondaryHeld = true;
      placeQueued = true;
    }
  });
  renderer.domElement.addEventListener("pointermove", (event) => {
    updateDragGhostPosition(event.clientX, event.clientY);
    const browserLocked = document.pointerLockElement === renderer.domElement;
    const shouldLook = browserLocked || pointerLocked || looking;
    if (!shouldLook) return;
    let dx = 0;
    let dy = 0;
    if (browserLocked) {
      dx = event.movementX;
      dy = event.movementY;
    } else {
      dx = event.clientX - lastPointerX;
      dy = event.clientY - lastPointerY;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
    }
    if (dx === 0 && dy === 0) return;
    if (shouldLook) {
      yaw -= dx * 0.006;
      pitch = clamp(pitch - dy * 0.005, -1.45, 1.45);
      mouseDebugCounter += 1;
    }
  });
  renderer.domElement.addEventListener("pointerup", (event) => {
    looking = false;
    if (event.button === 0) primaryHeld = false;
    if (event.button === 2) secondaryHeld = false;
    if (event.button === 0) resetBreakProgress();
  });
  renderer.domElement.addEventListener("mouseup", (event) => {
    if (event.button === 0) primaryHeld = false;
    if (event.button === 2) secondaryHeld = false;
    if (event.button === 0) resetBreakProgress();
  });
  renderer.domElement.addEventListener("pointercancel", () => {
    looking = false;
    primaryHeld = false;
    secondaryHeld = false;
    resetBreakProgress();
  });

  if (renderDistanceSlider) {
    const stop = (event) => event.stopPropagation();
    renderDistanceSlider.addEventListener("pointerdown", stop);
    renderDistanceSlider.addEventListener("mousedown", stop);
    renderDistanceSlider.addEventListener("click", stop);
  }
  renderer.domElement.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const delta = Math.sign(event.deltaY);
      if (!delta) return;
      if (inventoryOpen) return;
      selectedSlot = (selectedSlot + delta + HOTBAR_SIZE) % HOTBAR_SIZE;
      renderHotbar();
    },
    { passive: false },
  );

  window.addEventListener("keydown", (event) => {
    if (event.code === "Escape") {
      if (inventoryOpen) {
        setInventoryOpen(false);
        return;
      }
      pointerLocked = false;
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      renderer.domElement.classList.remove("is-pointer-locked");
      crosshair?.classList.remove("visible");
      primaryHeld = false;
      secondaryHeld = false;
      setHudVisible(true);
      setHelpStatus("Hold left mouse and drag");
      return;
    }
    if (event.code === "KeyE" && !event.repeat) {
      setInventoryOpen(!inventoryOpen);
      return;
    }
    if (event.code === "KeyQ" && !event.repeat && !inventoryOpen) {
      dropSelectedItem();
      return;
    }
    const slot = slotKeyMap.indexOf(event.code);
    if (slot >= 0 && slot < HOTBAR_SIZE && !inventoryOpen) {
      selectedSlot = slot;
      renderHotbar();
    }
    if (event.code === "KeyR" && !inventoryOpen) {
      if (!eatSelectedItem()) {
        world.resetPlayer();
      }
    }
    if (event.code === "Space" && !event.repeat && creativeMode) {
      const now = performance.now();
      if (now - lastSpaceTapAt <= 280) {
        world.toggleFlyMode();
      }
      lastSpaceTapAt = now;
    }
    if (event.code === "KeyP") {
      perfMode = perfMode === "fast" ? "balanced" : "fast";
      perfMode = world.setPerformanceProfile?.(perfMode) ?? perfMode;
      savePlayerState();
    }
  });

  if (inventoryCloseButton) {
    inventoryCloseButton.addEventListener("click", (event) => {
      event.stopPropagation();
      setInventoryOpen(false);
    });
  }

  window.addEventListener("pointerlockchange", () => {
    const browserLocked = document.pointerLockElement === renderer.domElement;
    if (browserLocked) {
      pointerLocked = true;
      renderer.domElement.classList.add("is-pointer-locked");
      crosshair?.classList.add("visible");
      setHudVisible(false);
      setHelpStatus("Mouse locked (Esc to release)");
    } else if (!looking) {
      pointerLocked = false;
      renderer.domElement.classList.remove("is-pointer-locked");
      crosshair?.classList.remove("visible");
      setHudVisible(true);
      setHelpStatus("Hold left mouse and drag");
    }
  });

  window.addEventListener("resize", () => {
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
    camera.aspect = viewport.clientWidth / viewport.clientHeight;
    camera.updateProjectionMatrix();
  });
}

function animate() {
  const delta = Math.min(clock.getDelta(), 0.033);
  saveTimer += delta;
  fpsSmoothed = fpsSmoothed * 0.92 + (1 / Math.max(delta, 0.0001)) * 0.08;
  breakCooldown = Math.max(0, breakCooldown - delta);
  placeCooldown = Math.max(0, placeCooldown - delta);
  const movement = input.movement;
  if (input.consumeFlyToggle()) {
    const enabled = world.toggleFlyMode();
    setWorldStatus(enabled ? "Mode: fly" : "Mode: walk");
  }
  world.step(delta, movement, yaw, input.consumeJump());
  updateHunger(delta, movement);
  updateMobs(delta);

  const origin = world.getEyePosition();
  eye.copy(origin);
  look.set(
    Math.cos(pitch) * Math.sin(yaw),
    Math.sin(pitch),
    Math.cos(pitch) * Math.cos(yaw),
  );
  camera.position.copy(eye);
  camera.lookAt(eye.clone().add(look));
  updateSkyAtmosphere(delta, eye);

  activeHit = world.raycast(origin, look, 8);
  updateTargetReadout(activeHit);
  updateTargetOutline(activeHit, breakProgress);
  updateTargetCrack(activeHit, breakProgress, breakDuration);

  if (primaryHeld && activeHit) {
    if (creativeMode) {
      if (breakTarget && sameTarget(breakTarget, activeHit)) {
        resetBreakProgress();
      }
      const removed = world.removeBlock(activeHit.x, activeHit.y, activeHit.z);
      if (typeof removed === "number" && removed > 0) {
        addInventory(removed, 1);
      }
    } else {
      const blockType = world.getBlockType?.(activeHit.x, activeHit.y, activeHit.z);
      const needed = getBreakDuration(blockType);
      if (!breakTarget || !sameTarget(breakTarget, activeHit)) {
        breakTarget = { x: activeHit.x, y: activeHit.y, z: activeHit.z };
        breakProgress = 0;
        breakDuration = needed;
      } else if (breakDuration !== needed) {
        breakDuration = needed;
      }
      breakProgress += delta;
      if (breakProgress >= breakDuration && breakCooldown <= 0) {
        const removed = world.removeBlock(activeHit.x, activeHit.y, activeHit.z);
        if (typeof removed === "number" && removed > 0) {
          spawnItemDrop(removed, activeHit.x + 0.5, activeHit.y + 0.5, activeHit.z + 0.5);
        }
        breakCooldown = 0.1;
        resetBreakProgress();
      }
    }
  } else if (primaryHeld && attackMobInCrosshair(activeHit)) {
    resetBreakProgress();
  } else {
    resetBreakProgress();
  }
  if ((secondaryHeld || placeQueued) && activeHit && placeCooldown <= 0) {
    const targetBlock = world.getBlockType?.(activeHit.x, activeHit.y, activeHit.z);
    if (targetBlock === 9) {
      openStation("table");
      secondaryHeld = false;
      placeQueued = false;
      return requestAnimationFrame(animate);
    }
    if (targetBlock === 10) {
      openStation("furnace");
      secondaryHeld = false;
      placeQueued = false;
      return requestAnimationFrame(animate);
    }
    const place = {
      x: activeHit.x + activeHit.normal.x,
      y: activeHit.y + activeHit.normal.y,
      z: activeHit.z + activeHit.normal.z,
    };
    const selectedStack = getHotbarStack(selectedSlot);
    const selectedId = selectedStack?.id ?? world.hotbar[selectedSlot].id;
    if (selectedStack || creativeMode) {
      if (isPlaceableId(selectedId) && canPlace(selectedId)) {
        const placed = world.placeBlock(place.x, place.y, place.z, selectedId);
        if (placed) {
          if (!creativeMode) {
            removeFromSlot(selectedSlot, 1);
          }
          placeCooldown = 0.14;
        }
      }
    }
  }
  placeQueued = false;

  updateItemDrops(delta);
  updateFurnace(delta);

  setLookStatus(pointerLocked ? "Free look (cursor hidden)" : looking ? "Drag to look" : "Hold left mouse and drag");

  renderer.render(scene, camera);
  updateHUD();
  if (saveTimer >= 0.8) {
    saveTimer = 0;
    savePlayerState();
  }
  requestAnimationFrame(animate);
}

function updateHUD() {
  const pos = world.player.position;
  const stats = world.getDebugStats?.() ?? { loadedChunks: 0, visibleChunks: 0, dirtyChunks: 0 };
  setWorldStatus(`XYZ ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}`);
  setMouseStatus(`events ${mouseDebugCounter}`);
  setModeStatus(creativeMode ? "Creative" : world.getFlyMode() ? "Fly" : "Walk");
  setHealthStatus(`${world.getHearts?.() ?? 10}/${world.getMaxHearts?.() ?? 10} hearts`);
  setPerfStatus(
    `${(stats.profile ?? perfMode).toUpperCase()} | R ${world.getRenderRadius?.() ?? 0} | FPS ${fpsSmoothed.toFixed(0)} | C ${stats.loadedChunks}/${stats.visibleChunks} | Q ${stats.dirtyChunks}`,
  );
  setTimeStatus(`Day ${(world.getTimeOfDay?.() ?? 0).toFixed(2)}`);
  updateStatusBars();
  if (!buildStampRendered) {
    buildStampRendered = true;
  }
}

function updateStatusBars() {
  const hearts = world.getHearts?.() ?? 10;
  const maxHearts = world.getMaxHearts?.() ?? 10;
  if (healthBar) {
    healthBar.style.setProperty("--meter-value", `${clamp(hearts / Math.max(1, maxHearts), 0, 1)}`);
  }
  if (hungerBar) {
    hungerBar.style.setProperty("--meter-value", `${clamp(hunger / 10, 0, 1)}`);
  }
}

function updateHunger(delta, movement) {
  const moving = Math.abs(movement.forward) + Math.abs(movement.backward) + Math.abs(movement.left) + Math.abs(movement.right);
  hungerCooldown += delta;
  if (moving > 0) {
    const drain = creativeMode ? 0 : delta * (movement.boost ? 0.08 : 0.035);
    hunger = Math.max(0, hunger - drain);
  }
  if (!creativeMode && hunger <= 0 && hungerCooldown >= 4.5) {
    hungerCooldown = 0;
    world.player.healthHearts = Math.max(0, world.player.healthHearts - 1);
    if (world.player.healthHearts <= 0) {
      world.player.healthHearts = world.player.maxHearts;
      world.resetPlayer?.();
      hunger = 10;
    }
  }
}

function renderHotbar() {
  if (!hotbar) return;
  hotbar.innerHTML = "";
  world.hotbar.forEach((block, index) => {
    const btn = document.createElement("button");
    btn.className = `hotbar-slot${index === selectedSlot ? " active" : ""}`;
    const stack = getHotbarStack(index);
    const count = creativeMode ? "\u221e" : String(stack?.count ?? 0);
    btn.innerHTML = "";
    if (stack) {
      btn.appendChild(createBlockIcon(stack.id));
    } else {
      const empty = document.createElement("div");
      empty.className = "slot-empty";
      empty.textContent = "Empty";
      btn.appendChild(empty);
    }
    const meta = document.createElement("div");
    meta.className = "slot-meta";
    meta.innerHTML = `<span class="slot-num">${index + 1}</span><span class="slot-count">${count}</span>`;
    btn.appendChild(meta);
    btn.title = stack ? blockNameForId(stack.id) : "Empty";
    btn.addEventListener("click", () => {
      selectedSlot = index;
      renderHotbar();
      savePlayerState();
    });
    hotbar.appendChild(btn);
  });
  if (selectedBlockReadout) {
    const stack = getHotbarStack(selectedSlot);
    const count = creativeMode ? "\u221e" : String(stack?.count ?? 0);
    selectedBlockReadout.textContent = stack ? `${blockNameForId(stack.id)} (${count})` : "Empty";
  }
  if (inventoryOpen) {
    refreshInventorySlots();
  }
}

function renderInventoryOverlay() {
  if (!inventoryGrid || !inventoryHotbar) return;
  renderCreativePalette();
  inventoryGrid.innerHTML = "";
  inventoryHotbar.innerHTML = "";
  for (let i = HOTBAR_SIZE; i < INVENTORY_SIZE; i += 1) {
    const btn = createInventorySlotButton(i, i < HOTBAR_SIZE);
    inventoryGrid.appendChild(btn);
  }
  for (let i = 0; i < HOTBAR_SIZE; i += 1) {
    const btn = createInventorySlotButton(i, true);
    inventoryHotbar.appendChild(btn);
  }
  renderCraftingGrid();
  renderFurnaceUI();
}

function renderCreativePalette() {
  if (!creativePalette) return;
  creativePalette.innerHTML = "";
  if (!creativeMode) return;
  const paletteIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
  for (const id of paletteIds) {
    const btn = document.createElement("button");
    btn.className = "inventory-slot";
    btn.type = "button";
    btn.appendChild(createBlockIcon(id));
    const meta = document.createElement("div");
    meta.className = "slot-meta";
    meta.innerHTML = `<span class="slot-num">${blockNameForId(id)}</span><span class="slot-count">\u221e</span>`;
    btn.appendChild(meta);
    btn.title = `${blockNameForId(id)} (creative)`;
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!creativeMode) return;
      if (draggedStack) {
        placeDraggedStackToAnyEmpty(id);
      } else {
        draggedStack = makeStack(id, 64);
        syncDragGhost();
        dragSourceIndex = -1;
        syncDragGhost();
        refreshInventorySlots();
      }
    });
    btn.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!creativeMode) return;
      draggedStack = makeStack(id, 64);
        syncDragGhost();
      dragSourceIndex = -1;
      syncDragGhost();
      refreshInventorySlots();
    });
    creativePalette.appendChild(btn);
  }
}

function placeDraggedStackToAnyEmpty(id) {
  if (!draggedStack) {
    draggedStack = makeStack(id, 64);
    syncDragGhost();
    return;
  }
  if (draggedStack.id !== id) return;
  addInventory(id, draggedStack.count);
  clearDragState();
  refreshInventorySlots();
}

function renderCraftingGrid() {
  if (!craftingGrid || !craftingOutput) return;
  craftingGrid.innerHTML = "";
  craftingGrid.classList.toggle("crafting-grid-3", craftingPatternSize === 3);
  const visibleSlots = craftingPatternSize * craftingPatternSize;
  for (let i = 0; i < visibleSlots; i += 1) {
    craftingGrid.appendChild(createStationSlotButton("crafting", i));
  }
  const output = craftOutputForCrafting();
  syncStationOutput(craftingOutput, output);
}

function renderFurnaceUI() {
  if (!furnaceInput || !furnaceFuel || !furnaceOutput) return;
  syncStationSlotButton(furnaceInput, getFurnaceSlot(0), "furnace", 0);
  syncStationSlotButton(furnaceFuel, getFurnaceSlot(1), "furnace", 1);
  const output = craftOutputForFurnace();
  syncStationOutput(furnaceOutput, output, furnaceProgress, furnaceBurnTime);
}

function createStationSlotButton(kind, index) {
  const btn = document.createElement("button");
  btn.className = "inventory-slot";
  btn.type = "button";
  btn.dataset.slotKind = kind;
  btn.dataset.slotIndex = String(index);
  btn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    handleStationSlotClick(kind, index, event.shiftKey);
  });
  btn.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    handleStationSlotContext(kind, index);
  });
  btn.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    beginStationDrag(kind, index, btn, event.pointerId);
  });
  btn.addEventListener("pointerup", (event) => {
    event.stopPropagation();
    if (draggedStack && dragPointerId === event.pointerId) {
      finishStationDrag(kind, index);
    }
  });
  syncStationSlotButton(btn, kind === "crafting" ? getCraftingSlot(index) : getFurnaceSlot(index), kind, index);
  return btn;
}

function syncStationSlotButton(btn, stack, kind, index) {
  btn.innerHTML = "";
  btn.classList.toggle("drag-source", dragSourceIndex === index && draggedStack);
  if (stack) {
    btn.appendChild(createBlockIcon(stack.id));
    const meta = document.createElement("div");
    meta.className = "slot-meta";
    meta.innerHTML = `<span class="slot-num">${index + 1}</span><span class="slot-count">${stack.count}</span>`;
    btn.appendChild(meta);
  } else {
    const empty = document.createElement("div");
    empty.className = "slot-empty";
    empty.textContent = kind === "crafting" ? "Empty" : "Idle";
    btn.appendChild(empty);
  }
}

function syncStationOutput(btn, output, progress = 0, burn = 0) {
  btn.innerHTML = "";
  if (output) {
    btn.appendChild(createBlockIcon(output.id));
    const meta = document.createElement("div");
    meta.className = "slot-meta";
    meta.innerHTML = `<span class="slot-num">out</span><span class="slot-count">${output.count}</span>`;
    btn.appendChild(meta);
  } else {
    const empty = document.createElement("div");
    empty.className = "slot-empty";
    empty.textContent = "Output";
    btn.appendChild(empty);
  }
  btn.dataset.progress = String(progress.toFixed(2));
  btn.dataset.burn = String(burn.toFixed(2));
}

function handleStationSlotClick(kind, index, shiftKey) {
  if (!draggedStack) {
    if (kind === "crafting") {
      const slot = getCraftingSlot(index);
      if (!slot) return;
      draggedStack = makeStack(slot.id, slot.count);
        syncDragGhost();
      dragSourceIndex = index;
      setCraftingSlot(index, null);
      refreshInventorySlots();
      renderCraftingGrid();
      return;
    }
    const slot = getFurnaceSlot(index);
    if (!slot) return;
    draggedStack = makeStack(slot.id, slot.count);
        syncDragGhost();
    dragSourceIndex = index;
    setFurnaceSlot(index, null);
    refreshInventorySlots();
    renderFurnaceUI();
    return;
  }
  if (kind === "crafting") {
    placeStackIntoCrafting(index, shiftKey);
  } else {
    placeStackIntoFurnace(index, shiftKey);
  }
}

function handleStationSlotContext(kind, index) {
  if (!draggedStack) {
    if (kind === "crafting") {
      const slot = getCraftingSlot(index);
      if (!slot) return;
      const take = Math.max(1, Math.floor(slot.count / 2));
      draggedStack = makeStack(slot.id, take);
        syncDragGhost();
      dragSourceIndex = index;
      slot.count -= take;
      if (slot.count <= 0) setCraftingSlot(index, null);
      renderCraftingGrid();
      return;
    }
    const slot = getFurnaceSlot(index);
    if (!slot) return;
    const take = Math.max(1, Math.floor(slot.count / 2));
    draggedStack = makeStack(slot.id, take);
        syncDragGhost();
    dragSourceIndex = index;
    slot.count -= take;
    if (slot.count <= 0) setFurnaceSlot(index, null);
    renderFurnaceUI();
    return;
  }
}

function beginStationDrag(kind, index, btn, pointerId) {
  if (draggedStack) return;
  const slot = kind === "crafting" ? getCraftingSlot(index) : getFurnaceSlot(index);
  if (!slot) return;
  draggedStack = makeStack(slot.id, slot.count);
        syncDragGhost();
  dragSourceIndex = index;
  dragPointerId = pointerId;
  if (kind === "crafting") setCraftingSlot(index, null);
  else setFurnaceSlot(index, null);
  try {
    btn.setPointerCapture?.(pointerId);
  } catch {}
  renderCraftingGrid();
  renderFurnaceUI();
}

function finishStationDrag(kind, index) {
  if (!draggedStack) return;
  if (kind === "crafting") placeStackIntoCrafting(index);
  else placeStackIntoFurnace(index);
}

function placeStackIntoCrafting(index, forceHalf = false) {
  if (!draggedStack) return;
  const target = getCraftingSlot(index);
  if (!target) {
    const amount = forceHalf ? Math.ceil(draggedStack.count / 2) : draggedStack.count;
    setCraftingSlot(index, makeStack(draggedStack.id, amount));
    draggedStack.count -= amount;
  } else if (target.id === draggedStack.id) {
    const space = 64 - target.count;
    const amount = Math.min(space, forceHalf ? Math.ceil(draggedStack.count / 2) : draggedStack.count);
    target.count += amount;
    draggedStack.count -= amount;
  }
  if (draggedStack.count <= 0) clearDragState();
  renderCraftingGrid();
  refreshInventorySlots();
}

function placeStackIntoFurnace(index, forceHalf = false) {
  if (!draggedStack) return;
  const target = getFurnaceSlot(index);
  if (!target) {
    const amount = forceHalf ? Math.ceil(draggedStack.count / 2) : draggedStack.count;
    setFurnaceSlot(index, makeStack(draggedStack.id, amount));
    draggedStack.count -= amount;
  } else if (target.id === draggedStack.id) {
    const space = 64 - target.count;
    const amount = Math.min(space, forceHalf ? Math.ceil(draggedStack.count / 2) : draggedStack.count);
    target.count += amount;
    draggedStack.count -= amount;
  }
  if (draggedStack.count <= 0) clearDragState();
  renderFurnaceUI();
  refreshInventorySlots();
}

function craftFromGrid() {
  const output = craftOutputForCrafting();
  if (!output) return false;
  if (!addInventory(output.id, output.count)) return false;
  if (output.id === 11) {
    consumeCrafting(5, 1);
  } else if (output.id === 9) {
    consumeCrafting(11, 4);
  } else if (output.id === 10) {
    consumeCrafting(3, 8);
  } else if (output.id === 13) {
    consumeCrafting(12, 3);
  }
  renderCraftingGrid();
  refreshInventorySlots();
  savePlayerState();
  return true;
}

function consumeCrafting(id, amount) {
  let remaining = amount;
  for (let i = 0; i < craftingSlots.length && remaining > 0; i += 1) {
    const slot = craftingSlots[i];
    if (!slot || slot.id !== id) continue;
    const take = Math.min(slot.count, remaining);
    slot.count -= take;
    remaining -= take;
    if (slot.count <= 0) craftingSlots[i] = null;
  }
}

function updateFurnace(delta) {
  const input = furnaceSlots[0];
  const fuel = furnaceSlots[1];
  const output = furnaceSlots[2];
  if (!input || input.id !== 8 || input.count <= 0) {
    furnaceProgress = 0;
    if (!fuel || fuel.count <= 0) furnaceBurnTime = 0;
    renderFurnaceUI();
    return;
  }
  if (furnaceBurnTime <= 0) {
    if (!fuel || !isFuelId(fuel.id) || fuel.count <= 0) {
      furnaceProgress = 0;
      renderFurnaceUI();
      return;
    }
    fuel.count -= 1;
    if (fuel.count <= 0) furnaceSlots[1] = null;
    furnaceBurnTime = 4.5;
  }
  furnaceBurnTime = Math.max(0, furnaceBurnTime - delta);
  furnaceProgress += delta;
  if (furnaceProgress >= 3.2) {
    if (output && output.id !== 12 && output.count > 0) {
      furnaceProgress = 3.2;
      renderFurnaceUI();
      return;
    }
    furnaceProgress = 0;
    input.count -= 1;
    if (input.count <= 0) furnaceSlots[0] = null;
    if (!output) {
      furnaceSlots[2] = makeStack(12, 1);
    } else if (output.id === 12 && output.count < 64) {
      output.count += 1;
    }
  }
  renderFurnaceUI();
}

function openStation(mode) {
  craftingMode = mode === "table" ? "table" : "player";
  craftingPatternSize = craftingMode === "table" ? 3 : 2;
  setInventoryOpen(true);
  renderCraftingGrid();
  renderFurnaceUI();
  savePlayerState();
}

function createInventorySlotButton(index, isHotbarRow) {
  const btn = document.createElement("button");
  btn.className = `inventory-slot${isHotbarRow && index === selectedSlot ? " active" : ""}`;
  btn.type = "button";
  btn.dataset.slotIndex = String(index);
  btn.dataset.hotbar = isHotbarRow ? "true" : "false";
  btn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.button === 2) return;
    handleInventorySlotClick(index, event.shiftKey);
  });
  btn.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    handleInventorySlotContext(index);
  });
  btn.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    beginDragFromSlot(index, btn, event.pointerId);
  });
  btn.addEventListener("pointerup", (event) => {
    event.stopPropagation();
    if (draggedStack && dragPointerId === event.pointerId) {
      finishDragOnSlot(index);
    }
  });
  btn.addEventListener("pointerenter", () => {
    if (draggedStack) btn.classList.add("drag-over");
  });
  btn.addEventListener("pointerleave", () => {
    btn.classList.remove("drag-over");
  });
  syncSlotButton(btn, index);
  return btn;
}

function syncInventoryUI() {
  renderHotbar();
  renderInventoryOverlay();
  updateSelectedBlockReadout();
}

function updateSelectedBlockReadout() {
  if (!selectedBlockReadout) return;
  const stack = getHotbarStack(selectedSlot);
  const count = creativeMode ? "\u221e" : String(stack?.count ?? 0);
  selectedBlockReadout.textContent = stack ? `${blockNameForId(stack.id)} (${count})` : "Empty";
}

function syncSlotButton(btn, index) {
  const stack = getSlot(index);
  btn.innerHTML = "";
  btn.classList.toggle("active", index === selectedSlot && index < HOTBAR_SIZE);
  btn.classList.toggle("drag-source", dragSourceIndex === index && draggedStack);
  if (stack) {
    btn.appendChild(createBlockIcon(stack.id));
    const meta = document.createElement("div");
    meta.className = "slot-meta";
    meta.innerHTML = `<span class="slot-num">${index + 1}</span><span class="slot-count">${creativeMode ? "\u221e" : stack.count}</span>`;
    btn.appendChild(meta);
  } else {
    const empty = document.createElement("div");
    empty.className = "slot-empty";
    empty.textContent = "Empty";
    btn.appendChild(empty);
  }
}

function refreshInventorySlots() {
  inventoryGrid?.querySelectorAll(".inventory-slot").forEach((btn) => {
    const index = Number(btn.dataset.slotIndex);
    syncSlotButton(btn, index);
  });
  inventoryHotbar?.querySelectorAll(".inventory-slot").forEach((btn) => {
    const index = Number(btn.dataset.slotIndex);
    syncSlotButton(btn, index);
  });
  updateSelectedBlockReadout();
}

function setInventoryOpen(next) {
  inventoryOpen = Boolean(next);
  document.body.classList.toggle("inventory-open", inventoryOpen);
  if (inventoryOverlay) {
    inventoryOverlay.setAttribute("aria-hidden", inventoryOpen ? "false" : "true");
  }
  if (inventoryOpen) {
    pointerLocked = false;
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    }
    renderer.domElement.classList.remove("is-pointer-locked");
    crosshair?.classList.remove("visible");
    setHudVisible(true);
    renderInventoryOverlay();
    refreshInventorySlots();
  } else {
    clearDragState();
    setHudVisible(true);
    setHelpStatus(pointerLocked ? "Mouse locked (Esc to release)" : "Hold left mouse and drag");
  }
}

function clearDragState() {
  draggedStack = null;
  dragSourceIndex = -1;
  dragPointerId = null;
  hideDragGhost();
  document.querySelectorAll(".inventory-slot.drag-over").forEach((el) => el.classList.remove("drag-over"));
  document.querySelectorAll(".inventory-slot.drag-source").forEach((el) => el.classList.remove("drag-source"));
}

function handleInventorySlotClick(index, shiftKey) {
  const slot = getSlot(index);
  if (!draggedStack) {
    if (!slot) {
      if (selectedSlot === index && index < HOTBAR_SIZE) {
        selectedSlot = index;
        renderHotbar();
      }
      return;
    }
    if (shiftKey) {
      moveStackToFirstFreeSlot(index);
      return;
    }
    if (index < HOTBAR_SIZE) {
      selectedSlot = index;
      renderHotbar();
      return;
    }
    draggedStack = makeStack(slot.id, slot.count);
        syncDragGhost();
    dragSourceIndex = index;
    setSlot(index, null);
    refreshInventorySlots();
    return;
  }
  if (index === dragSourceIndex) {
    commitDraggedStack();
    return;
  }
  placeDraggedStack(index);
}

function handleInventorySlotContext(index) {
  const slot = getSlot(index);
  if (!slot) return;
  if (!draggedStack) {
    draggedStack = makeStack(slot.id, slot.count);
        syncDragGhost();
    dragSourceIndex = index;
    dragPointerId = null;
    setSlot(index, null);
    refreshInventorySlots();
    return;
  }
  placeDraggedStack(index);
}

function beginDragFromSlot(index, btn, pointerId) {
  const slot = getSlot(index);
  if (!slot || draggedStack) return;
  if (pointerId == null) return;
  draggedStack = makeStack(slot.id, slot.count);
        syncDragGhost();
  dragSourceIndex = index;
  dragPointerId = pointerId;
  btn.classList.add("drag-source");
  setSlot(index, null);
  try {
    btn.setPointerCapture?.(pointerId);
  } catch {
    // ignore capture failures
  }
  syncDragGhost();
  refreshInventorySlots();
}

function finishDragOnSlot(index) {
  if (!draggedStack) return;
  placeDraggedStack(index);
}

function placeDraggedStack(index, forceHalf = false) {
  if (!draggedStack) return;
  const target = getSlot(index);
  if (!target) {
    const amount = forceHalf ? Math.ceil(draggedStack.count / 2) : draggedStack.count;
    setSlot(index, makeStack(draggedStack.id, amount));
    draggedStack.count -= amount;
  } else if (target.id === draggedStack.id) {
    const space = 64 - target.count;
    const amount = Math.min(space, forceHalf ? Math.ceil(draggedStack.count / 2) : draggedStack.count);
    target.count += amount;
    draggedStack.count -= amount;
  } else {
    const temp = { id: target.id, count: target.count };
    setSlot(index, makeStack(draggedStack.id, forceHalf ? Math.ceil(draggedStack.count / 2) : draggedStack.count));
    draggedStack = temp;
    dragSourceIndex = index;
  }
  if (draggedStack.count <= 0) {
    clearDragState();
    refreshInventorySlots();
  } else {
    refreshInventorySlots();
  }
}

function commitDraggedStack() {
  if (!draggedStack) return;
  if (dragSourceIndex >= 0 && !getSlot(dragSourceIndex)) {
    setSlot(dragSourceIndex, makeStack(draggedStack.id, draggedStack.count));
  } else if (draggedStack.count > 0) {
    addInventory(draggedStack.id, draggedStack.count);
  }
  clearDragState();
  refreshInventorySlots();
}

function moveStackToFirstFreeSlot(index) {
  const slot = getSlot(index);
  if (!slot) return;
  const copy = makeStack(slot.id, slot.count);
  setSlot(index, null);
  const targetIndex = findFirstFreeSlot();
  if (targetIndex >= 0) {
    setSlot(targetIndex, copy);
  } else {
    setSlot(index, copy);
  }
  refreshInventorySlots();
}

function findFirstFreeSlot() {
  for (let i = 0; i < INVENTORY_SIZE; i += 1) {
    if (!getSlot(i)) return i;
  }
  return -1;
}

function createBlockIcon(blockId) {
  const canvas = document.createElement("canvas");
  canvas.width = 24;
  canvas.height = 24;
  canvas.className = "slot-icon";
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  drawBlockPreview(ctx, canvas.width, canvas.height, blockId);
  return canvas;
}

function createDragGhost() {
  const ghost = document.createElement("div");
  ghost.className = "inventory-slot drag-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.display = "none";
  document.body.appendChild(ghost);
  return ghost;
}

function syncDragGhost() {
  if (!dragGhost) return;
  dragGhost.innerHTML = "";
  if (!draggedStack) {
    dragGhost.style.display = "none";
    return;
  }
  dragGhost.style.display = "block";
  dragGhost.appendChild(createBlockIcon(draggedStack.id));
  const meta = document.createElement("div");
  meta.className = "slot-meta";
  meta.innerHTML = `<span class="slot-num">drag</span><span class="slot-count">${draggedStack.count}</span>`;
  dragGhost.appendChild(meta);
}

function updateDragGhostPosition(x, y) {
  if (!dragGhost || !draggedStack) return;
  dragGhost.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
}

function hideDragGhost() {
  if (!dragGhost) return;
  dragGhost.style.display = "none";
  dragGhost.style.transform = "translate(-9999px, -9999px)";
}

function initTimeControls() {
  if (timePauseButton) {
    timePauseButton.addEventListener("click", (event) => {
      event.stopPropagation();
      setTimePaused?.(!timePaused);
    });
    timePauseButton.addEventListener("pointerdown", (event) => event.stopPropagation());
  }
  if (timeDayButton) {
    timeDayButton.addEventListener("click", (event) => {
      event.stopPropagation();
      setTimeOfDayAndRefresh(0.22);
    });
    timeDayButton.addEventListener("pointerdown", (event) => event.stopPropagation());
  }
  if (timeNightButton) {
    timeNightButton.addEventListener("click", (event) => {
      event.stopPropagation();
      setTimeOfDayAndRefresh(0.78);
    });
    timeNightButton.addEventListener("pointerdown", (event) => event.stopPropagation());
  }
  updateTimeControls();
}

function initCraftingControls() {
  if (craftingOutput) {
    craftingOutput.addEventListener("click", (event) => {
      event.stopPropagation();
      craftFromGrid();
    });
    craftingOutput.addEventListener("pointerdown", (event) => event.stopPropagation());
  }
  if (furnaceInput) {
    furnaceInput.addEventListener("click", (event) => {
      event.stopPropagation();
      handleStationSlotClick("furnace", 0, event.shiftKey);
    });
    furnaceInput.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      handleStationSlotContext("furnace", 0);
    });
  }
  if (furnaceFuel) {
    furnaceFuel.addEventListener("click", (event) => {
      event.stopPropagation();
      handleStationSlotClick("furnace", 1, event.shiftKey);
    });
    furnaceFuel.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      handleStationSlotContext("furnace", 1);
    });
  }
  if (furnaceOutput) {
    furnaceOutput.addEventListener("click", (event) => {
      event.stopPropagation();
      const output = getFurnaceSlot(2);
      if (output) {
        if (addInventory(output.id, output.count)) {
          setFurnaceSlot(2, null);
          renderFurnaceUI();
          savePlayerState();
        }
      }
    });
  }
  renderCraftingGrid();
  renderFurnaceUI();
}

function updateTargetReadout(hit) {
  if (!targetReadout) return;
  targetReadout.textContent = hit ? `${hit.x}, ${hit.y}, ${hit.z}` : "No target";
}

function setHelpStatus(message) {
  if (!helpCard) return;
  const node = helpCard.querySelector("[data-lock-status]") || createStatusRow("data-lock-status", "Mouse");
  node.querySelector("strong").textContent = message;
}

function setWorldStatus(message) {
  if (!helpCard) return;
  const node = helpCard.querySelector("[data-world-status]") || createStatusRow("data-world-status", "World");
  node.querySelector("strong").textContent = message;
}

function setBuildStamp(message) {
  if (!helpCard) return;
  const node = helpCard.querySelector("[data-build-stamp]") || createStatusRow("data-build-stamp", "Build");
  node.querySelector("strong").textContent = message;
}

function setMouseStatus(message) {
  if (!helpCard) return;
  const node = helpCard.querySelector("[data-mouse-status]") || createStatusRow("data-mouse-status", "Mouse");
  node.querySelector("strong").textContent = message;
}

function setLookStatus(message) {
  if (!helpCard) return;
  const node = helpCard.querySelector("[data-look-status]") || createStatusRow("data-look-status", "Look");
  node.querySelector("strong").textContent = message;
}

function setModeStatus(message) {
  if (!helpCard) return;
  const node = helpCard.querySelector("[data-mode-status]") || createStatusRow("data-mode-status", "Mode");
  node.querySelector("strong").textContent = message;
}

function setHealthStatus(message) {
  if (!helpCard) return;
  const node = helpCard.querySelector("[data-health-status]") || createStatusRow("data-health-status", "Hearts");
  node.querySelector("strong").textContent = message;
}

function setPerfStatus(message) {
  if (!helpCard) return;
  const node = helpCard.querySelector("[data-perf-status]") || createStatusRow("data-perf-status", "Perf");
  node.querySelector("strong").textContent = message;
}

function setTimeStatus(message) {
  if (!helpCard) return;
  const node = helpCard.querySelector("[data-time-status]") || createStatusRow("data-time-status", "Sky");
  node.querySelector("strong").textContent = message;
}

function setTimePaused(next) {
  timePaused = Boolean(next);
  world.setTimePaused?.(timePaused);
  updateTimeControls();
  savePlayerState();
}

function setTimeOfDayAndRefresh(value) {
  world.setTimeOfDay?.(value);
  updateTimeControls();
  savePlayerState();
}

function updateTimeControls() {
  if (timePauseButton) {
    timePauseButton.textContent = timePaused ? "Resume" : "Pause";
  }
}

function setHudVisible(visible) {
  document.body.classList.toggle("hud-hidden", !visible);
}

function createTargetOutline() {
  const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02));
  const material = new THREE.LineBasicMaterial({ color: 0xe7f8ff });
  const lines = new THREE.LineSegments(geometry, material);
  lines.visible = false;
  return lines;
}

function updateTargetOutline(hit, progress = 0) {
  if (!hit) {
    targetOutline.visible = false;
    targetFill.visible = false;
    return;
  }
  targetOutline.visible = true;
  targetFill.visible = true;
  targetOutline.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  targetFill.position.copy(targetOutline.position);
  const eased = clamp(progress, 0, 1);
  targetFill.material.opacity = 0.06 + eased * 0.22;
  const scale = 1.005 + eased * 0.03;
  targetFill.scale.set(scale, scale, scale);
  targetOutline.scale.set(scale, scale, scale);
}

function updateTargetCrack(hit, progress = 0, duration = 0) {
  if (!hit || creativeMode || !primaryHeld) {
    targetCrack.visible = false;
    return;
  }
  const ratio = duration > 0 ? clamp(progress / duration, 0, 1) : 0;
  if (ratio <= 0) {
    targetCrack.visible = false;
    return;
  }
  const stage = clamp(Math.floor(ratio * 8), 0, 7);
  targetCrack.visible = true;
  targetCrack.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  targetCrack.scale.setScalar(1.01 + ratio * 0.02);
  targetCrack.material.map = crackTextures[stage];
  targetCrack.material.opacity = 0.16 + ratio * 0.28;
  targetCrack.material.needsUpdate = true;
}

function createTargetFill() {
  const geometry = new THREE.BoxGeometry(1.005, 1.005, 1.005);
  const material = new THREE.MeshBasicMaterial({
    color: 0xb8ecff,
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  return mesh;
}

const crackTextures = createCrackTextures();

function createTargetCrack() {
  const geometry = new THREE.BoxGeometry(1.01, 1.01, 1.01);
  const material = new THREE.MeshBasicMaterial({
    color: 0x0f1b27,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    alphaTest: 0.05,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  return mesh;
}

function createCrackTextures() {
  const stages = [];
  for (let stage = 0; stage < 8; stage += 1) {
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(24, 18, 13, 0.95)";
    ctx.lineWidth = 1.5 + stage * 0.22;
    const lines = 8 + stage * 4;
    for (let i = 0; i < lines; i += 1) {
      const x1 = crackHash(stage * 31 + i * 7, stage * 19 + i * 13) * size;
      const y1 = crackHash(stage * 23 + i * 11, stage * 17 + i * 5) * size;
      const x2 = x1 + (crackHash(stage * 29 + i * 3, stage * 41 + i * 9) - 0.5) * 44;
      const y2 = y1 + (crackHash(stage * 37 + i * 2, stage * 13 + i * 4) - 0.5) * 44;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    stages.push(texture);
  }
  return stages;
}

function crackHash(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function resetBreakProgress() {
  breakTarget = null;
  breakProgress = 0;
  breakDuration = 0;
  if (targetFill?.material) {
    targetFill.material.opacity = 0.09;
  }
  if (targetCrack?.material) {
    targetCrack.visible = false;
    targetCrack.material.opacity = 0;
  }
  targetFill?.scale.set(1, 1, 1);
  targetOutline?.scale.set(1, 1, 1);
}

function sameTarget(a, b) {
  return a && b && a.x === b.x && a.y === b.y && a.z === b.z;
}

function getBreakDuration(blockType) {
  switch (blockType) {
    case 3: return 2.4; // stone
    case 5: return 1.35; // log
    case 6: return 0.75; // leaves
    case 4: return 0.95; // sand
    case 2: return 1.6; // dirt
    case 1: return 1.55; // grass
    case 7: return 0.55; // water
    case 8: return 2.1; // iron ore
    case 9: return 1.25; // crafting table
    case 10: return 1.75; // furnace
    case 11: return 1.2; // planks
    default: return 1.4;
  }
}

function blockNameForId(blockId) {
  return BLOCK_REGISTRY[blockId]?.name ?? "Block";
}

function isCraftingTableBlock(id) {
  return id === 9;
}

function isFurnaceBlock(id) {
  return id === 10;
}

function isPlaceableId(id) {
  return [1, 2, 3, 4, 5, 6, 7, 9, 10, 11].includes(id);
}

function isFuelId(id) {
  return id === 5 || id === 11;
}

function isFoodId(id) {
  return id === 15 || id === 16;
}

function craftOutputForCrafting() {
  const grid = craftingSlots.slice(0, craftingPatternSize * craftingPatternSize);
  const total = (id) => grid.reduce((sum, slot) => sum + (slot?.id === id ? slot.count : 0), 0);
  const nonEmpty = grid.filter(Boolean);
  if (nonEmpty.length === 1 && nonEmpty[0].id === 5 && nonEmpty[0].count >= 1) {
    return { id: 11, count: 4 };
  }
  if (total(11) >= 4 && nonEmpty.every((slot) => slot.id === 11)) {
    return { id: 9, count: 1 };
  }
  if (total(3) >= 8 && nonEmpty.every((slot) => slot.id === 3)) {
    return { id: 10, count: 1 };
  }
  if (total(12) >= 3 && nonEmpty.every((slot) => slot.id === 12)) {
    return { id: 13, count: 1 };
  }
  return null;
}

function craftOutputForFurnace() {
  const input = furnaceSlots[0];
  const fuel = furnaceSlots[1];
  if (!input || !fuel) return null;
  if (input.id === 8 && input.count >= 1 && isFuelId(fuel.id) && fuel.count >= 1) {
    return { id: 12, count: 1 };
  }
  return null;
}

function createInitialInventory() {
  return Array.from({ length: INVENTORY_SIZE }, () => null);
}

function cloneInventory(source) {
  return source.map((slot) => (slot ? { id: slot.id, count: slot.count } : null));
}

function copyInventory(source, target = inventory) {
  for (let i = 0; i < INVENTORY_SIZE; i += 1) {
    const slot = source[i];
    target[i] = slot ? { id: slot.id, count: slot.count } : null;
  }
}

function makeStack(id, count = 1) {
  return { id, count };
}

function getSlot(index) {
  return inventory[index] ?? null;
}

function setSlot(index, stack) {
  inventory[index] = stack && stack.count > 0 ? { id: stack.id, count: stack.count } : null;
}

function getHotbarStack(index) {
  return getSlot(index);
}

function addInventory(blockId, delta) {
  if (delta <= 0) {
    removeInventory(blockId, Math.abs(delta));
    return true;
  }
  let remaining = delta;
  for (let i = 0; i < INVENTORY_SIZE && remaining > 0; i += 1) {
    const slot = getSlot(i);
    if (!slot || slot.id !== blockId || slot.count >= 64) continue;
    const space = 64 - slot.count;
    const add = Math.min(space, remaining);
    slot.count += add;
    remaining -= add;
  }
  for (let i = 0; i < INVENTORY_SIZE && remaining > 0; i += 1) {
    if (getSlot(i)) continue;
    const add = Math.min(64, remaining);
    setSlot(i, makeStack(blockId, add));
    remaining -= add;
  }
  syncInventoryUI();
  return remaining <= 0;
}

function removeInventory(blockId, amount) {
  let remaining = amount;
  for (let i = 0; i < INVENTORY_SIZE && remaining > 0; i += 1) {
    const slot = getSlot(i);
    if (!slot || slot.id !== blockId) continue;
    const take = Math.min(slot.count, remaining);
    slot.count -= take;
    remaining -= take;
    if (slot.count <= 0) setSlot(i, null);
  }
  syncInventoryUI();
}

function removeFromSlot(index, amount) {
  const slot = getSlot(index);
  if (!slot) return 0;
  const take = Math.min(slot.count, amount);
  slot.count -= take;
  if (slot.count <= 0) setSlot(index, null);
  syncInventoryUI();
  return take;
}

function countItem(blockId) {
  let total = 0;
  for (const slot of inventory) {
    if (slot?.id === blockId) total += slot.count;
  }
  return total;
}

function canPlace(blockId) {
  if (creativeMode) return true;
  return countItem(blockId) > 0;
}

function fillCreativeInventory() {
  for (let i = 0; i < HOTBAR_SIZE; i += 1) {
    const item = world.hotbar[i];
    setSlot(i, makeStack(item.id, 64));
  }
  for (let i = HOTBAR_SIZE; i < INVENTORY_SIZE; i += 1) {
    setSlot(i, null);
  }
  syncInventoryUI();
}

function clearSurvivalInventory() {
  for (let i = 0; i < INVENTORY_SIZE; i += 1) {
    setSlot(i, null);
  }
  syncInventoryUI();
}

function getCraftingSlot(index) {
  return craftingSlots[index] ?? null;
}

function setCraftingSlot(index, stack) {
  craftingSlots[index] = stack && stack.count > 0 ? { id: stack.id, count: stack.count } : null;
}

function clearCraftingGrid() {
  for (let i = 0; i < craftingSlots.length; i += 1) setCraftingSlot(i, null);
}

function getFurnaceSlot(index) {
  return furnaceSlots[index] ?? null;
}

function setFurnaceSlot(index, stack) {
  furnaceSlots[index] = stack && stack.count > 0 ? { id: stack.id, count: stack.count } : null;
}

function clearFurnaceSlots() {
  for (let i = 0; i < furnaceSlots.length; i += 1) setFurnaceSlot(i, null);
}

function dropSelectedItem() {
  if (creativeMode) return;
  const stack = getHotbarStack(selectedSlot);
  const count = stack?.count ?? 0;
  if (count <= 0) return;
  const selected = world.hotbar[selectedSlot];
  removeFromSlot(selectedSlot, 1);
  const origin = world.getEyePosition();
  const forward = new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch) * 0.25,
    Math.cos(yaw) * Math.cos(pitch),
  ).normalize();
  spawnItemDrop(
    selected.id,
    origin.x + forward.x * 1.15,
    origin.y + forward.y * 0.45 - 0.08,
    origin.z + forward.z * 1.15,
    1.0,
    forward,
  );
}

function eatSelectedItem() {
  const stack = getHotbarStack(selectedSlot);
  if (!stack || !isFoodId(stack.id)) return false;
  hunger = Math.min(10, hunger + (stack.id === 16 ? 4 : 2));
  if (!creativeMode) {
    removeFromSlot(selectedSlot, 1);
  }
  hungerCooldown = 0;
  savePlayerState();
  return true;
}

function spawnAmbientMobs() {
  if (mobs.length) return;
  const base = world.player.position.clone();
  for (let i = 0; i < 6; i += 1) {
    const x = base.x + (Math.random() - 0.5) * 18;
    const z = base.z + (Math.random() - 0.5) * 18;
    const y = getSurfaceHeightAt(x, z) + 0.35;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.8, 0.8),
      new THREE.MeshLambertMaterial({ color: i % 2 === 0 ? 0xf2d7b3 : 0xc8d6a8 }),
    );
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    mobs.push({
      type: i % 2 === 0 ? "pig" : "chicken",
      mesh,
      velocity: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2),
      turnTimer: 1 + Math.random() * 2,
      health: 3,
    });
  }
}

function updateMobs(delta) {
  if (!mobs.length) return;
  const playerPos = world.player.position;
  for (let i = mobs.length - 1; i >= 0; i -= 1) {
    const mob = mobs[i];
    mob.turnTimer -= delta;
    if (mob.turnTimer <= 0) {
      mob.turnTimer = 1.2 + Math.random() * 1.8;
      mob.velocity.x = (Math.random() - 0.5) * 1.4;
      mob.velocity.z = (Math.random() - 0.5) * 1.4;
    }
    const target = new THREE.Vector3(mob.velocity.x, 0, mob.velocity.z);
    if (target.lengthSq() > 0.0001) {
      target.normalize().multiplyScalar(delta * 1.2);
      mob.mesh.position.add(target);
    }
    mob.mesh.position.y = getSurfaceHeightAt(mob.mesh.position.x, mob.mesh.position.z) + 0.35;
    mob.mesh.rotation.y += delta * 0.8;
    const dist = mob.mesh.position.distanceTo(playerPos);
    if (dist > 40) {
      scene.remove(mob.mesh);
      mob.mesh.geometry.dispose();
      mob.mesh.material.dispose();
      mobs.splice(i, 1);
    }
  }
}

function attackMobInCrosshair(hit) {
  if (!hit) return false;
  const origin = world.getEyePosition();
  const forward = new THREE.Vector3(
    Math.cos(pitch) * Math.sin(yaw),
    Math.sin(pitch),
    Math.cos(pitch) * Math.cos(yaw),
  ).normalize();
  let bestIndex = -1;
  let bestDot = 0.95;
  for (let i = 0; i < mobs.length; i += 1) {
    const mob = mobs[i];
    const toMob = mob.mesh.position.clone().sub(origin);
    const distance = toMob.length();
    if (distance > 3.2) continue;
    toMob.normalize();
    const dot = toMob.dot(forward);
    if (dot > bestDot) {
      bestDot = dot;
      bestIndex = i;
    }
  }
  if (bestIndex < 0) return false;
  const mob = mobs[bestIndex];
  mob.health -= 1;
  mob.mesh.scale.multiplyScalar(0.92);
  if (mob.health <= 0) {
    const dropId = mob.type === "pig" ? 15 : 16;
    spawnItemDrop(dropId, mob.mesh.position.x, mob.mesh.position.y + 0.4, mob.mesh.position.z, 0.85);
    scene.remove(mob.mesh);
    mob.mesh.geometry.dispose();
    mob.mesh.material.dispose();
    mobs.splice(bestIndex, 1);
  }
  return true;
}

function spawnItemDrop(blockId, x, y, z, pickupDelay = 0.45, forward = null) {
  const texture = createDropIconTexture(blockId);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.22, 0.22),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
  );
  mesh.position.set(x, y, z);
  scene.add(mesh);
  itemDrops.push({
    blockId,
    mesh,
    velocity: forward
      ? forward.clone().multiplyScalar(5.25).setY(2.0)
      : new THREE.Vector3((Math.random() - 0.5) * 0.8, 1.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8),
    age: 0,
    pickupDelay,
  });
}

function createDropIconTexture(blockId) {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawBlockPreview(ctx, canvas.width, canvas.height, blockId);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function updateItemDrops(delta) {
  const playerPos = world.player.position;
  for (let i = itemDrops.length - 1; i >= 0; i -= 1) {
    const drop = itemDrops[i];
    drop.age += delta;
    drop.velocity.y -= 14 * delta;
    drop.mesh.position.addScaledVector(drop.velocity, delta);
    const groundY = getSurfaceHeightAt(drop.mesh.position.x, drop.mesh.position.z);
    const minY = groundY + 0.42;
    if (drop.mesh.position.y < minY) {
      drop.mesh.position.y = minY;
      drop.velocity.y *= -0.15;
      drop.velocity.x *= 0.7;
      drop.velocity.z *= 0.7;
    }
    drop.mesh.rotation.y += delta * 2.4;
    const dist = drop.mesh.position.distanceTo(playerPos);
    if (drop.age >= drop.pickupDelay && dist < 1.2) {
      addInventory(drop.blockId, 1);
      scene.remove(drop.mesh);
      drop.mesh.geometry.dispose();
      drop.mesh.material.dispose();
      itemDrops.splice(i, 1);
    }
  }
}

function getSurfaceHeightAt(x, z) {
  const wx = Math.floor(x);
  const wz = Math.floor(z);
  for (let y = 31; y >= 0; y -= 1) {
    const type = world.getBlockType?.(wx, y, wz);
    if (type && type !== 0 && type !== 7) {
      return y + 1;
    }
    if (type === 7) {
      return y + 0.9;
    }
  }
  return 0;
}

function drawBlockPreview(ctx, width, height, blockId) {
  const blocks = {
    1: {
      base: [110, 180, 78],
      top: [132, 206, 96],
      dirt: [132, 96, 60],
    },
    2: { base: [132, 96, 60] },
    3: { base: [138, 145, 152] },
    4: { base: [220, 201, 145] },
    5: { base: [122, 81, 47], ring: [85, 56, 31] },
    6: { base: [91, 154, 72] },
    7: { base: [86, 158, 224], shimmer: [186, 241, 255] },
    8: { base: [138, 145, 152], ore: [198, 118, 72] },
    9: { base: [162, 110, 63], accent: [88, 60, 33] },
    10: { base: [112, 118, 124], accent: [35, 39, 46] },
    11: { base: [187, 137, 82] },
    12: { base: [220, 220, 220] },
    13: { base: [186, 186, 192] },
    14: { base: [86, 158, 224], shimmer: [186, 241, 255] },
  };
  const spec = blocks[blockId] ?? blocks[3];
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = false;
  fillPreview(ctx, 0, 0, width, height, spec.base);
  if (blockId === 1) {
    fillPreview(ctx, 0, 0, width, 7, spec.top);
    fillPreview(ctx, 0, 16, width, 8, spec.dirt);
    specklePreview(ctx, 0, 7, width, 9, [[96, 160, 62], [140, 202, 98]]);
  } else if (blockId === 5) {
    specklePreview(ctx, 0, 0, width, height, [[101, 66, 38], [146, 101, 61]]);
    drawRing(ctx, width / 2, height / 2, 6, spec.ring);
  } else if (blockId === 7) {
    specklePreview(ctx, 0, 0, width, height, [[72, 140, 214], [116, 198, 248], [186, 241, 255]]);
    for (let y = 1; y < height; y += 4) {
      for (let x = 0; x < width; x += 1) {
        if ((x + y) % 6 < 2) {
          ctx.fillStyle = "rgb(186,241,255)";
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  } else if (blockId === 8) {
    specklePreview(ctx, 0, 0, width, height, [[116, 123, 132], [168, 174, 182], [198, 118, 72]]);
  } else if (blockId === 9) {
    fillPreview(ctx, 0, 0, width, height, spec.base);
    for (let py = 0; py < height; py += 4) {
      for (let px = 0; px < width; px += 1) {
        fillPreview(ctx, px, py, 1, 1, spec.accent);
      }
    }
  } else if (blockId === 10) {
    fillPreview(ctx, 0, 0, width, height, spec.base);
    ctx.fillStyle = "rgb(35,39,46)";
    ctx.fillRect(6, 6, 12, 12);
  } else if (blockId === 11) {
    specklePreview(ctx, 0, 0, width, height, [[168, 121, 70], [187, 137, 82], [208, 152, 92]]);
  } else if (blockId === 12) {
    specklePreview(ctx, 0, 0, width, height, [[180, 180, 180], [220, 220, 220], [160, 160, 160]]);
  } else if (blockId === 13) {
    specklePreview(ctx, 0, 0, width, height, [[150, 150, 160], [186, 186, 192], [120, 120, 130]]);
  } else if (blockId === 14) {
    specklePreview(ctx, 0, 0, width, height, [[72, 140, 214], [116, 198, 248], [186, 241, 255]]);
  } else {
    specklePreview(ctx, 0, 0, width, height, [spec.base]);
  }
}

function fillPreview(ctx, x, y, width, height, color) {
  ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
  ctx.fillRect(x, y, width, height);
}

function specklePreview(ctx, x, y, width, height, colors) {
  for (let py = y; py < y + height; py += 2) {
    for (let px = x; px < x + width; px += 2) {
      const color = colors[(px + py) % colors.length];
      ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

function drawRing(ctx, cx, cy, radius, color) {
  ctx.strokeStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
}

function savePlayerState() {
  try {
    const p = world.player.position;
    localStorage.setItem(
      PLAYER_STATE_KEY,
      JSON.stringify({
        x: p.x,
        y: p.y,
        z: p.z,
        selectedSlot,
        flyMode: world.getFlyMode(),
        creativeMode,
        gameMode: creativeMode ? "creative" : "survival",
        healthHearts: world.getHearts?.() ?? 10,
        hunger,
        perfMode,
        renderRadius: world.getRenderRadius?.() ?? 2,
        timePaused,
        timeOfDay: world.getTimeOfDay?.() ?? 0.32,
        shadowsEnabled,
        craftingMode,
        craftingPatternSize,
        furnaceProgress,
        furnaceBurnTime,
        craftingSlots: craftingSlots.map((slot) => (slot ? { id: slot.id, count: slot.count } : null)),
        furnaceSlots: furnaceSlots.map((slot) => (slot ? { id: slot.id, count: slot.count } : null)),
      }),
    );
    localStorage.setItem(
      INVENTORY_STATE_KEY,
      JSON.stringify(inventory.map((slot) => (slot ? { id: slot.id, count: slot.count } : null))),
    );
  } catch {
    // best effort only
  }
}

function loadPlayerState() {
  try {
    let state = null;
    const playerRaw = localStorage.getItem(PLAYER_STATE_KEY);
    if (playerRaw) {
      state = JSON.parse(playerRaw);
      world.setPlayerState?.(state);
      if (Number.isInteger(state.selectedSlot)) {
        selectedSlot = clamp(state.selectedSlot, 0, HOTBAR_SIZE - 1);
      }
      if (typeof state.creativeMode === "boolean") {
        creativeMode = state.creativeMode;
      }
      if (state.gameMode === "creative" || state.gameMode === "survival") {
        creativeMode = state.gameMode === "creative";
      }
      if (state.perfMode === "fast" || state.perfMode === "balanced") {
        perfMode = state.perfMode;
      }
      if (Number.isFinite(state.renderRadius)) {
        world.setRenderRadius?.(state.renderRadius);
      }
      if (typeof state.timePaused === "boolean") {
        timePaused = state.timePaused;
      }
      if (Number.isFinite(state.timeOfDay)) {
        world.setTimeOfDay?.(state.timeOfDay);
      }
      if (typeof state.shadowsEnabled === "boolean") {
        shadowsEnabled = state.shadowsEnabled;
      }
      if (Number.isFinite(state.hunger)) {
        hunger = clamp(state.hunger, 0, 10);
      }
      if (state.craftingMode === "player" || state.craftingMode === "table") {
        craftingMode = state.craftingMode;
      }
      if (Number.isInteger(state.craftingPatternSize)) {
        craftingPatternSize = clamp(state.craftingPatternSize, 2, 3);
      }
      if (Number.isFinite(state.furnaceProgress)) {
        furnaceProgress = Math.max(0, state.furnaceProgress);
      }
      if (Number.isFinite(state.furnaceBurnTime)) {
        furnaceBurnTime = Math.max(0, state.furnaceBurnTime);
      }
    }
    const invRaw = localStorage.getItem(INVENTORY_STATE_KEY);
    if (invRaw) {
      const list = JSON.parse(invRaw);
      if (Array.isArray(list)) {
        for (let i = 0; i < INVENTORY_SIZE; i += 1) {
          const entry = list[i];
          if (entry && Number.isFinite(entry.id) && Number.isFinite(entry.count)) {
            setSlot(i, makeStack(entry.id, Math.max(0, Math.floor(entry.count))));
          } else {
            setSlot(i, null);
          }
        }
      }
    }
    if (state && Array.isArray(state.craftingSlots)) {
      for (let i = 0; i < craftingSlots.length; i += 1) {
        const entry = state.craftingSlots[i];
        setCraftingSlot(i, entry && Number.isFinite(entry.id) && Number.isFinite(entry.count) ? makeStack(entry.id, Math.max(0, Math.floor(entry.count))) : null);
      }
    }
    if (state && Array.isArray(state.furnaceSlots)) {
      for (let i = 0; i < furnaceSlots.length; i += 1) {
        const entry = state.furnaceSlots[i];
        setFurnaceSlot(i, entry && Number.isFinite(entry.id) && Number.isFinite(entry.count) ? makeStack(entry.id, Math.max(0, Math.floor(entry.count))) : null);
      }
    }
    refreshInventorySlots();
    renderCraftingGrid();
    renderFurnaceUI();
    setShadowsEnabled(shadowsEnabled);
    updateStatusBars();
  } catch {
    // ignore malformed storage
  }
}

function createStatusRow(attr, label) {
  const row = document.createElement("div");
  row.setAttribute(attr, "true");
  row.innerHTML = `<span>${label}</span><strong></strong>`;
  helpCard.appendChild(row);
  return row;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function updateSkyAtmosphere(delta, eyePosition = null) {
  const time = world.getTimeOfDay?.() ?? 0.32;
  const angle = time * Math.PI * 2;
  const daylight = Math.max(0, Math.sin(angle));
  const dusk = Math.max(0, Math.sin(angle + Math.PI * 0.2));
  const daySky = new THREE.Color(0x87bfee);
  const duskSky = new THREE.Color(0xf2ab6d);
  const nightSky = new THREE.Color(0x091426);
  const sky = nightSky.clone().lerp(daySky, daylight).lerp(duskSky, Math.min(0.55, dusk * 0.45));
  const underwater = isCameraUnderwater(eyePosition);
  underwaterOverlay?.classList.toggle("visible", underwater);
  underwaterOverlay?.setAttribute("aria-hidden", underwater ? "false" : "true");
  const underwaterSky = new THREE.Color(0x1c5ea8);
  const underwaterFog = new THREE.Color(0x3f87cf);
  const activeSky = underwater ? underwaterSky : sky;
  scene.background = activeSky;
  if (scene.fog) {
    scene.fog.color.copy(underwater ? underwaterFog : sky);
    scene.fog.near = underwater ? 1.8 : 28 + daylight * 10;
    scene.fog.far = underwater ? 10.5 : 96 + daylight * 40;
  }
}

function isCameraUnderwater(eyePosition) {
  if (!eyePosition) return false;
  const type = world.getBlockType?.(
    Math.floor(eyePosition.x),
    Math.floor(eyePosition.y),
    Math.floor(eyePosition.z),
  );
  return type === 7;
}

function initRenderDistanceControl() {
  if (!renderDistanceSlider || !renderDistanceValue) return;
  const initial = world.getRenderRadius?.() ?? 2;
  renderDistanceSlider.value = String(initial);
  renderDistanceValue.textContent = String(initial);
  renderDistanceSlider.addEventListener("input", () => {
    const radius = world.setRenderRadius?.(Number(renderDistanceSlider.value)) ?? Number(renderDistanceSlider.value);
    renderDistanceValue.textContent = String(radius);
    savePlayerState();
  });
}

function initModeToggleControl() {
  if (!modeToggleButton) return;
  modeToggleButton.addEventListener("click", (event) => {
    event.stopPropagation();
    applyGameMode(!creativeMode);
    savePlayerState();
    renderHotbar();
  });
  modeToggleButton.addEventListener("pointerdown", (event) => event.stopPropagation());
  updateModeToggleButton();
}

function initShadowToggleControl() {
  if (!shadowToggleButton) return;
  shadowToggleButton.addEventListener("click", (event) => {
    event.stopPropagation();
    setShadowsEnabled(!shadowsEnabled);
    savePlayerState();
  });
  shadowToggleButton.addEventListener("pointerdown", (event) => event.stopPropagation());
  updateShadowToggleButton();
}

function setShadowsEnabled(next) {
  shadowsEnabled = Boolean(next);
  renderer.shadowMap.enabled = shadowsEnabled;
  world.setShadowsEnabled?.(shadowsEnabled);
  updateShadowToggleButton();
}

function updateShadowToggleButton() {
  if (!shadowToggleButton) return;
  shadowToggleButton.textContent = shadowsEnabled ? "Shadows On" : "Shadows Off";
}

function applyGameMode(nextCreative) {
  const wasCreative = creativeMode;
  if (wasCreative) {
    creativeInventorySnapshot = cloneInventory(inventory);
  } else {
    survivalInventorySnapshot = cloneInventory(inventory);
  }
  creativeMode = Boolean(nextCreative);
  world.setGameMode?.(creativeMode ? "creative" : "survival");
  if (!creativeMode) {
    world.setFlyMode?.(false);
    copyInventory(survivalInventorySnapshot);
  } else {
    copyInventory(creativeInventorySnapshot);
  }
  updateModeToggleButton();
  syncInventoryUI();
}

function updateModeToggleButton() {
  if (!modeToggleButton) return;
  modeToggleButton.textContent = creativeMode ? "Switch To Survival" : "Switch To Creative";
}
