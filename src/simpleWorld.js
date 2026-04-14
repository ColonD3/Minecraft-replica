import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";

const CHUNK_SIZE = 16;
const WORLD_HEIGHT = 32;
const PROFILES = {
  balanced: {
    renderRadius: 2,
    visibleRadiusPad: 1,
    unloadRadiusPad: 2,
    maxRebuildsPerStep: 2,
  },
  fast: {
    renderRadius: 1,
    visibleRadiusPad: 1,
    unloadRadiusPad: 1,
    maxRebuildsPerStep: 1,
  },
};
const PLAYER_HEIGHT = 1.8;
const PLAYER_RADIUS = 0.35;
const PLAYER_SPEED = 6.8;
const PLAYER_JUMP_SPEED = 8.2;
const GRAVITY = 22;
const TERMINAL_FALL_SPEED = 38;
const SAVE_KEY = "voxel-lite-save-1";
const EYE_HEIGHT = 1.62;

const BLOCKS = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  LOG: 5,
  LEAVES: 6,
  WATER: 7,
  IRON_ORE: 8,
  CRAFTING_TABLE: 9,
  FURNACE: 10,
  PLANKS: 11,
};

const HOTBAR = [
  { id: BLOCKS.GRASS, name: "Grass" },
  { id: BLOCKS.DIRT, name: "Dirt" },
  { id: BLOCKS.STONE, name: "Stone" },
  { id: BLOCKS.SAND, name: "Sand" },
  { id: BLOCKS.LOG, name: "Log" },
  { id: BLOCKS.LEAVES, name: "Leaves" },
];

export function createSimpleWorld(scene) {
  const player = {
    position: new THREE.Vector3(0.5, 18, 0.5),
    velocity: new THREE.Vector3(),
    grounded: false,
    flyMode: false,
    crouching: false,
    healthHearts: 10,
    maxHearts: 10,
  };
  let gameMode = "creative";
  const chunks = new Map();
  const dirty = new Set();
  const atlas = createTextureAtlas();
  const landMaterial = new THREE.MeshLambertMaterial({ map: atlas.texture });
  const waterMaterial = new THREE.MeshPhysicalMaterial({
    map: atlas.texture,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    roughness: 0.18,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    reflectivity: 0.85,
  });
  let profileName = "balanced";
  let profile = PROFILES[profileName];
  const ambient = new THREE.AmbientLight(0xffffff, 1.2);
  const sun = new THREE.DirectionalLight(0xffffff, 1.0);
  sun.position.set(0.7, 1.2, 0.4);
  sun.target.position.set(0, 0, 0);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 1024;
  sun.shadow.mapSize.height = 1024;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 96;
  sun.shadow.camera.left = -44;
  sun.shadow.camera.right = 44;
  sun.shadow.camera.top = 44;
  sun.shadow.camera.bottom = -44;
  sun.shadow.camera.zoom = 0.7;
  sun.shadow.bias = -0.0006;
  scene.add(ambient, sun);
  let shadowsEnabled = true;
  let timeOfDay = 0.32;
  let timePaused = false;
  const fallingSands = [];

  loadEdits();
  ensureAround(player.position.x, player.position.z);
  flushDirty(12);

  return {
    player,
    hotbar: HOTBAR,
    step,
    getEyePosition,
    raycast,
    getBlockType,
    placeBlock,
    removeBlock,
    resetPlayer,
    toggleFlyMode,
    setFlyMode,
    getFlyMode,
    setGameMode,
    getGameMode,
    getHearts,
    getMaxHearts,
    setPlayerState,
    getDebugStats,
    setPerformanceProfile,
    getPerformanceProfile,
    getTimeOfDay,
    setRenderRadius,
    getRenderRadius,
    setTimePaused,
    getTimePaused,
    setTimeOfDay,
    setShadowsEnabled,
  };

  function step(delta, movement, yaw = 0, jump = false) {
    updateDayNight(delta);
    const centerCX = Math.floor(player.position.x / CHUNK_SIZE);
    const centerCZ = Math.floor(player.position.z / CHUNK_SIZE);
    ensureAround(player.position.x, player.position.z);
    updateChunkVisibility(centerCX, centerCZ);
    unloadFarChunks(centerCX, centerCZ);
    flushDirty(profile.maxRebuildsPerStep);
    scanForUnsupportedSand(centerCX, centerCZ);
    stepFallingSands(delta);
    const forward = Number(movement.forward) - Number(movement.backward);
    const strafe = Number(movement.left) - Number(movement.right);
    const vertical = Number(movement.up) - Number(movement.down);
    player.crouching = !player.flyMode && movement.down;
    const speedBase = movement.boost ? PLAYER_SPEED * 1.7 : PLAYER_SPEED;
    const speed = player.crouching ? speedBase * 0.35 : speedBase;

    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const dirX = sin * forward + cos * strafe;
    const dirZ = cos * forward - sin * strafe;
    const len = Math.hypot(dirX, dirZ) || 1;
    const moveX = (dirX / len) * speed;
    const moveZ = (dirZ / len) * speed;

    player.velocity.x = moveX;
    player.velocity.z = moveZ;
    const wasGrounded = player.grounded;
    player.grounded = false;

    if (player.flyMode) {
      player.velocity.y = vertical * speed;
      player.grounded = false;
    } else {
      if (wasGrounded && jump) {
        player.velocity.y = PLAYER_JUMP_SPEED;
      }
      // Walking off an edge should start with a gentler drop than a full gravity tick.
      const gravityScale = wasGrounded && !jump ? 0.4 : 1;
      player.velocity.y = Math.max(
        player.velocity.y - GRAVITY * delta * gravityScale,
        -TERMINAL_FALL_SPEED,
      );
    }

    const impactSpeed = -player.velocity.y;
    const edgeSafeMove = player.crouching && !player.flyMode && wasGrounded;
    tryMove(player.velocity.x * delta, 0, 0, edgeSafeMove);
    tryMove(0, player.velocity.y * delta, 0, false);
    tryMove(0, 0, player.velocity.z * delta, edgeSafeMove);
    // Ground snap disabled: rely on pure collision + gravity for natural ledge movement.
    // maintainPlayerOnGround();
    if (gameMode === "survival" && !player.flyMode && !wasGrounded && player.grounded) {
      applyFallDamage(impactSpeed);
    }

    if (player.position.y < -8) {
      resetPlayer();
    }
  }

  function updateDayNight(delta) {
    if (!timePaused) {
      // ~7 minutes for a full cycle keeps motion visible without being distracting.
      timeOfDay = (timeOfDay + delta / 420) % 1;
    }
    const angle = timeOfDay * Math.PI * 2;
    const daylight = Math.max(0, Math.sin(angle));
    const dusk = Math.max(0, Math.sin(angle + Math.PI * 0.2));

    const daySky = new THREE.Color(0x87bfee);
    const duskSky = new THREE.Color(0xf2ab6d);
    const nightSky = new THREE.Color(0x091426);
    const sky = nightSky.clone().lerp(daySky, daylight).lerp(duskSky, Math.min(0.6, dusk * 0.5));
    scene.background = sky;
    if (scene.fog) {
      scene.fog.color.copy(sky);
      scene.fog.near = 28 + daylight * 10;
      scene.fog.far = 96 + daylight * 40;
    }

    ambient.intensity = shadowsEnabled ? 0.07 + daylight * 0.58 : 0.16 + daylight * 1.05;
    sun.intensity = shadowsEnabled ? 0.85 + daylight * 1.1 : 0.02 + daylight * 1.15;
    sun.position.set(Math.cos(angle), Math.max(-0.2, Math.sin(angle)), 0.35);
  }

  function tryMove(dx, dy, dz, edgeSafe = false) {
    if (dx !== 0) moveAxis("x", dx, edgeSafe);
    if (dy !== 0) moveAxis("y", dy, false);
    if (dz !== 0) moveAxis("z", dz, edgeSafe);
  }

  function moveAxis(axis, amount, edgeSafe = false) {
    const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.12));
    const step = amount / steps;
    for (let i = 0; i < steps; i += 1) {
      const previous = player.position[axis];
      player.position[axis] += step;
      resolveAxis(axis, step);
      if ((axis === "x" || axis === "z") && edgeSafe && !hasSupportBelow()) {
        player.position[axis] = previous;
        if (axis === "x") player.velocity.x = 0;
        if (axis === "z") player.velocity.z = 0;
      }
    }
  }

  function hasSupportBelow() {
    const checkY = Math.floor(player.position.y - 0.05);
    const xs = [
      player.position.x,
      player.position.x - PLAYER_RADIUS * 0.92,
      player.position.x + PLAYER_RADIUS * 0.92,
    ];
    const zs = [
      player.position.z,
      player.position.z - PLAYER_RADIUS * 0.92,
      player.position.z + PLAYER_RADIUS * 0.92,
    ];
    for (const sx of xs) {
      for (const sz of zs) {
        if (isSolid(Math.floor(sx), checkY, Math.floor(sz))) {
          return true;
        }
      }
    }
    return false;
  }

  function resolveAxis(axis, amount) {
    const minX = Math.floor(player.position.x - PLAYER_RADIUS);
    const maxX = Math.floor(player.position.x + PLAYER_RADIUS);
    const minY = Math.floor(player.position.y);
    const maxY = Math.floor(player.position.y + PLAYER_HEIGHT);
    const minZ = Math.floor(player.position.z - PLAYER_RADIUS);
    const maxZ = Math.floor(player.position.z + PLAYER_RADIUS);

    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        for (let z = minZ; z <= maxZ; z += 1) {
          if (!isSolid(x, y, z)) continue;
          if (axis === "x") {
            player.position.x = amount > 0 ? x - PLAYER_RADIUS - 0.001 : x + 1 + PLAYER_RADIUS + 0.001;
          } else if (axis === "y") {
            if (amount > 0) {
              player.position.y = y - PLAYER_HEIGHT - 0.001;
              player.velocity.y = Math.min(player.velocity.y, 0);
            } else {
              player.position.y = y + 1 + 0.001;
              player.grounded = true;
              player.velocity.y = 0;
            }
          } else if (axis === "z") {
            player.position.z = amount > 0 ? z - PLAYER_RADIUS - 0.001 : z + 1 + PLAYER_RADIUS + 0.001;
          }
        }
      }
    }
  }

  function getEyePosition() {
    const eyeHeight = player.crouching ? 1.47 : EYE_HEIGHT;
    return new THREE.Vector3(player.position.x, player.position.y + eyeHeight, player.position.z);
  }

  function resetPlayer() {
    player.position.set(0.5, 18, 0.5);
    player.velocity.set(0, 0, 0);
    player.grounded = false;
  }

  function toggleFlyMode() {
    if (gameMode !== "creative") {
      player.flyMode = false;
      return false;
    }
    player.flyMode = !player.flyMode;
    if (!player.flyMode) {
      player.velocity.y = 0;
    }
    return player.flyMode;
  }

  function getFlyMode() {
    return player.flyMode;
  }

  function setFlyMode(value) {
    if (gameMode !== "creative") {
      player.flyMode = false;
      return false;
    }
    player.flyMode = Boolean(value);
    if (!player.flyMode) {
      player.velocity.y = 0;
    }
    return player.flyMode;
  }

  function setGameMode(mode) {
    gameMode = mode === "survival" ? "survival" : "creative";
    if (gameMode !== "creative") {
      player.flyMode = false;
    }
    return gameMode;
  }

  function getGameMode() {
    return gameMode;
  }

  function getHearts() {
    return player.healthHearts;
  }

  function getMaxHearts() {
    return player.maxHearts;
  }

  function setPlayerState(state) {
    if (!state) return;
    if (Number.isFinite(state.x) && Number.isFinite(state.y) && Number.isFinite(state.z)) {
      player.position.set(state.x, state.y, state.z);
      player.velocity.set(0, 0, 0);
    }
    if (typeof state.flyMode === "boolean") {
      player.flyMode = state.flyMode;
    }
    if (state.gameMode === "creative" || state.gameMode === "survival") {
      gameMode = state.gameMode;
      if (gameMode !== "creative") {
        player.flyMode = false;
      }
    }
    if (Number.isFinite(state.healthHearts)) {
      player.healthHearts = clampNumber(state.healthHearts, 0, player.maxHearts);
    }
  }

  function raycast(origin, direction, maxDistance) {
    const dir = direction.clone().normalize();
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = dir.x >= 0 ? 1 : -1;
    const stepY = dir.y >= 0 ? 1 : -1;
    const stepZ = dir.z >= 0 ? 1 : -1;
    const tDeltaX = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
    const tDeltaY = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
    const tDeltaZ = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
    const nextX = x + (stepX > 0 ? 1 : 0);
    const nextY = y + (stepY > 0 ? 1 : 0);
    const nextZ = z + (stepZ > 0 ? 1 : 0);
    let tMaxX = dir.x === 0 ? Infinity : Math.abs((nextX - origin.x) / dir.x);
    let tMaxY = dir.y === 0 ? Infinity : Math.abs((nextY - origin.y) / dir.y);
    let tMaxZ = dir.z === 0 ? Infinity : Math.abs((nextZ - origin.z) / dir.z);
    let normal = { x: 0, y: 0, z: 0 };

    for (let i = 0; i < 128; i += 1) {
      if (isSolid(x, y, z)) return { x, y, z, normal };
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        if (tMaxX > maxDistance) break;
        x += stepX;
        tMaxX += tDeltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (tMaxY < tMaxZ) {
        if (tMaxY > maxDistance) break;
        y += stepY;
        tMaxY += tDeltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        if (tMaxZ > maxDistance) break;
        z += stepZ;
        tMaxZ += tDeltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
    }
    return null;
  }

  function getBlockType(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return BLOCKS.AIR;
    const chunk = chunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
    if (!chunk) {
      return terrainAt(x, y, z);
    }
    return chunk.blocks[blockIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE))];
  }

  function placeBlock(x, y, z, block) {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    if (getBlockType(x, y, z) !== BLOCKS.AIR) return false;
    setBlock(x, y, z, block);
    return true;
  }

  function removeBlock(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const previous = getBlockType(x, y, z);
    if (previous === BLOCKS.AIR) return false;
    const info = terrainInfo(x, z);
    const replacement = y <= info.waterLevel ? BLOCKS.WATER : BLOCKS.AIR;
    setBlock(x, y, z, replacement);
    return previous;
  }

  function setBlock(x, y, z, block, skipFalling = false) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = getChunk(cx, cz);
    const lx = mod(x, CHUNK_SIZE);
    const lz = mod(z, CHUNK_SIZE);
    const idx = blockIndex(lx, y, lz);
    chunk.blocks[idx] = block;
    const key = `${x},${y},${z}`;
    const generated = terrainAt(x, y, z);
    if (block === generated) {
      edits.delete(key);
    } else {
      edits.set(key, block);
    }
    markChunkDirty(cx, cz);
    // Rebuild neighboring chunk meshes when editing boundary blocks so exposed faces stay in sync.
    if (lx === 0) markChunkDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) markChunkDirty(cx + 1, cz);
    if (lz === 0) markChunkDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) markChunkDirty(cx, cz + 1);
    saveEdits();
    if (!skipFalling && block === BLOCKS.SAND) {
      queueFallingSandIfUnsupported(x, y, z);
    }
  }

  function markChunkDirty(cx, cz) {
    const key = chunkKey(cx, cz);
    if (chunks.has(key)) {
      dirty.add(key);
    }
  }

  function ensureAround(worldX, worldZ) {
    const cx = Math.floor(worldX / CHUNK_SIZE);
    const cz = Math.floor(worldZ / CHUNK_SIZE);
    for (let dz = -profile.renderRadius; dz <= profile.renderRadius; dz += 1) {
      for (let dx = -profile.renderRadius; dx <= profile.renderRadius; dx += 1) {
        getChunk(cx + dx, cz + dz);
      }
    }
  }

  function flushDirty(maxCount = Infinity) {
    let rebuilt = 0;
    for (const key of dirty) {
      if (rebuilt >= maxCount) {
        break;
      }
      const chunk = chunks.get(key);
      if (!chunk) {
        dirty.delete(key);
        continue;
      }
      if (chunk.mesh) {
        disposeChunkMesh(chunk.mesh);
      }
      chunk.mesh = buildChunkMesh(chunk);
      if (chunk.mesh) scene.add(chunk.mesh);
      dirty.delete(key);
      rebuilt += 1;
    }
  }

  function updateChunkVisibility(centerCX, centerCZ) {
    const visibleRadius = profile.renderRadius + profile.visibleRadiusPad;
    for (const chunk of chunks.values()) {
      if (!chunk.mesh) continue;
      const dx = Math.abs(chunk.cx - centerCX);
      const dz = Math.abs(chunk.cz - centerCZ);
      chunk.mesh.visible = dx <= visibleRadius && dz <= visibleRadius;
    }
  }

  function unloadFarChunks(centerCX, centerCZ) {
    const unloadRadius = profile.renderRadius + profile.unloadRadiusPad;
    for (const chunk of Array.from(chunks.values())) {
      const dx = Math.abs(chunk.cx - centerCX);
      const dz = Math.abs(chunk.cz - centerCZ);
      if (dx <= unloadRadius && dz <= unloadRadius) {
        continue;
      }
      destroyChunk(chunk);
    }
  }

  function destroyChunk(chunk) {
    if (chunk.mesh) {
      disposeChunkMesh(chunk.mesh);
      chunk.mesh = null;
    }
    chunks.delete(chunk.key);
    dirty.delete(chunk.key);
  }

  function disposeChunkMesh(mesh) {
    scene.remove(mesh);
    mesh.traverse?.((child) => {
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    });
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      mesh.material.dispose();
    }
  }

  function getDebugStats() {
    let visibleChunks = 0;
    for (const chunk of chunks.values()) {
      if (chunk.mesh?.visible) {
        visibleChunks += 1;
      }
    }
    return {
      profile: profileName,
      loadedChunks: chunks.size,
      visibleChunks,
      dirtyChunks: dirty.size,
      gameMode,
      hearts: player.healthHearts,
    };
  }

  function setPerformanceProfile(nextName) {
    if (!Object.prototype.hasOwnProperty.call(PROFILES, nextName)) {
      return profileName;
    }
    profileName = nextName;
    profile = PROFILES[profileName];
    return profileName;
  }

  function getPerformanceProfile() {
    return profileName;
  }

  function getTimeOfDay() {
    return timeOfDay;
  }

  function setRenderRadius(radius) {
    const value = Math.max(1, Math.min(6, Math.floor(radius)));
    profile.renderRadius = value;
    return value;
  }

  function getRenderRadius() {
    return profile.renderRadius;
  }

  function setTimePaused(value) {
    timePaused = Boolean(value);
    return timePaused;
  }

  function getTimePaused() {
    return timePaused;
  }

  function setTimeOfDay(value) {
    if (!Number.isFinite(value)) return timeOfDay;
    timeOfDay = ((value % 1) + 1) % 1;
    return timeOfDay;
  }

  function setShadowsEnabled(enabled) {
    shadowsEnabled = Boolean(enabled);
    sun.castShadow = shadowsEnabled;
    return shadowsEnabled;
  }

  function applyFallDamage(impactSpeed) {
    const safeImpact = 11.5;
    if (impactSpeed <= safeImpact) return;
    const damage = Math.max(1, Math.floor((impactSpeed - safeImpact) / 2.2));
    player.healthHearts = clampNumber(player.healthHearts - damage, 0, player.maxHearts);
    if (player.healthHearts <= 0) {
      player.healthHearts = player.maxHearts;
      resetPlayer();
    }
  }

  function buildChunkMesh(chunk) {
    const landPositions = [];
    const landUvs = [];
    const waterPositions = [];
    const waterUvs = [];
    const baseX = chunk.cx * CHUNK_SIZE;
    const baseZ = chunk.cz * CHUNK_SIZE;
    for (let y = 0; y < WORLD_HEIGHT; y += 1) {
      for (let z = 0; z < CHUNK_SIZE; z += 1) {
        for (let x = 0; x < CHUNK_SIZE; x += 1) {
          const type = chunk.blocks[blockIndex(x, y, z)];
          if (type === BLOCKS.AIR) continue;
          const wx = baseX + x;
          const wz = baseZ + z;
          const targetPositions = type === BLOCKS.WATER ? waterPositions : landPositions;
          const targetUvs = type === BLOCKS.WATER ? waterUvs : landUvs;
          addBlockFaces(wx, y, wz, type, targetPositions, targetUvs, type === BLOCKS.WATER);
        }
      }
    }
    const meshes = [];
    if (landPositions.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(landPositions, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(landUvs, 2));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, landMaterial);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      meshes.push(mesh);
    }
    if (waterPositions.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(waterPositions, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(waterUvs, 2));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, waterMaterial);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      meshes.push(mesh);
    }
    if (!meshes.length) return null;
    if (meshes.length === 1) return meshes[0];
    const group = new THREE.Group();
    for (const mesh of meshes) {
      mesh.receiveShadow = mesh.receiveShadow ?? true;
      mesh.castShadow = mesh.castShadow ?? true;
      group.add(mesh);
    }
    return group;
  }

  function addBlockFaces(x, y, z, type, positions, uvs, watery = false) {
    const faces = [
      [1, 0, 0, [[1,0,0],[1,1,0],[1,1,1],[1,0,1]], faceTileFor(type, "east"), 0],
      [-1, 0, 0, [[0,0,1],[0,1,1],[0,1,0],[0,0,0]], faceTileFor(type, "west"), 0],
      [0, 1, 0, [[0,1,1],[1,1,1],[1,1,0],[0,1,0]], faceTileFor(type, "up"), type === BLOCKS.GRASS ? 1 : 0],
      [0, -1, 0, [[0,0,0],[1,0,0],[1,0,1],[0,0,1]], faceTileFor(type, "down"), 0],
      [0, 0, 1, [[1,0,1],[1,1,1],[0,1,1],[0,0,1]], faceTileFor(type, "south"), 0],
      [0, 0, -1, [[0,0,0],[0,1,0],[1,1,0],[1,0,0]], faceTileFor(type, "north"), 0],
    ];
    for (const [nx, ny, nz, corners, tile, rotation] of faces) {
      const neighborType = getBlockType(x + nx, y + ny, z + nz);
      if (watery && neighborType === BLOCKS.WATER) continue;
      if (isSolid(x + nx, y + ny, z + nz)) continue;
      pushQuad(x, y, z, corners, positions, uvs, tile, rotation);
    }
  }

  function pushQuad(x, y, z, corners, positions, uvs, tile, rotation = 0) {
    const tris = [0, 1, 2, 0, 2, 3];
    const uvCorners = rotation === 1
      ? [
          [tile.u0, tile.v0],
          [tile.u0, tile.v1],
          [tile.u1, tile.v1],
          [tile.u1, tile.v0],
        ]
      : [
          [tile.u0, tile.v1],
          [tile.u1, tile.v1],
          [tile.u1, tile.v0],
          [tile.u0, tile.v0],
        ];
    for (const i of tris) {
      const corner = corners[i];
      positions.push(x + corner[0], y + corner[1], z + corner[2]);
      const uv = uvCorners[i];
      uvs.push(uv[0], uv[1]);
    }
  }

  function faceTileFor(type, face) {
    const tile = atlas.tiles;
    if (type === BLOCKS.GRASS) {
      if (face === "up") return tile.grassTop;
      if (face === "down") return tile.dirt;
      return tile.grassTop;
    }
    if (type === BLOCKS.DIRT) return tile.dirt;
    if (type === BLOCKS.STONE) return tile.stone;
    if (type === BLOCKS.SAND) return tile.sand;
    if (type === BLOCKS.LOG) {
      if (face === "up" || face === "down") return tile.logEnd;
      return tile.logSide;
    }
    if (type === BLOCKS.LEAVES) return tile.leaves;
    if (type === BLOCKS.WATER) return tile.water;
    if (type === BLOCKS.IRON_ORE) return tile.ironOre;
    if (type === BLOCKS.CRAFTING_TABLE) return tile.craftingTable;
    if (type === BLOCKS.FURNACE) return tile.furnace;
    if (type === BLOCKS.PLANKS) return tile.planks;
    return tile.missing;
  }

  function isSolid(x, y, z) {
    if (y < 0) return true;
    if (y >= WORLD_HEIGHT) return false;
    const chunk = chunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
    const type = chunk ? chunk.blocks[blockIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE))] : terrainAt(x, y, z);
    return isCollisionSolidType(type);
  }

  function groundHeightAt(x, z) {
    const chunk = chunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
    if (chunk) {
      for (let y = WORLD_HEIGHT - 1; y >= 0; y -= 1) {
        const type = chunk.blocks[blockIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE))];
        if (isCollisionSolidType(type)) return y;
      }
    }
    for (let y = WORLD_HEIGHT - 1; y >= 0; y -= 1) {
      if (isCollisionSolidType(terrainAt(x, y, z))) return y;
    }
    return -1;
  }

  function terrainAt(x, y, z) {
    const info = terrainInfo(x, z);
    if (y > info.height) {
      return y <= info.waterLevel ? BLOCKS.WATER : BLOCKS.AIR;
    }
    if (y === info.height) return info.top;
    if (y >= info.height - 2) return info.sub;
    if (y >= 3 && y < info.height - 2) {
      const oreNoise = hash(x * 29 + y * 17, z * 31 - y * 13);
      if (oreNoise > 0.989 && y < info.height - 4) return BLOCKS.IRON_ORE;
    }
    return BLOCKS.STONE;
  }

  function getChunk(cx, cz) {
    const key = chunkKey(cx, cz);
    let chunk = chunks.get(key);
    if (chunk) return chunk;
    chunk = {
      cx,
      cz,
      key,
      blocks: new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE),
      mesh: null,
    };
    fillChunk(chunk);
    chunks.set(key, chunk);
    dirty.add(key);
    return chunk;
  }

  function fillChunk(chunk) {
    const baseX = chunk.cx * CHUNK_SIZE;
    const baseZ = chunk.cz * CHUNK_SIZE;
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const wx = baseX + x;
        const wz = baseZ + z;
        const info = terrainInfo(wx, wz);
        const height = info.height;
        for (let y = 0; y < WORLD_HEIGHT; y += 1) {
          const idx = blockIndex(x, y, z);
          if (y > height) {
            chunk.blocks[idx] = y <= info.waterLevel ? BLOCKS.WATER : BLOCKS.AIR;
          } else if (y === height) {
            chunk.blocks[idx] = info.top;
          } else if (y >= height - 2) {
            chunk.blocks[idx] = info.sub;
          } else {
            chunk.blocks[idx] = BLOCKS.STONE;
          }
        }
      }
    }
    applyTrees(chunk, baseX, baseZ);
    applyEdits(chunk);
  }

  function applyTrees(chunk, baseX, baseZ) {
    for (let z = 1; z < CHUNK_SIZE - 1; z += 1) {
      for (let x = 1; x < CHUNK_SIZE - 1; x += 1) {
        const wx = baseX + x;
        const wz = baseZ + z;
        const info = terrainInfo(wx, wz);
        if (info.top !== BLOCKS.GRASS) continue;
        if (info.height <= info.waterLevel + 1) continue;
        const treeChance = hash(wx * 17 + 13, wz * 19 - 7);
        if (treeChance > 0.08) continue;

        const trunkHeight = 3 + Math.floor(hash(wx * 23 + 3, wz * 29 + 5) * 3);
        const trunkBaseY = info.height + 1;
        for (let i = 0; i < trunkHeight; i += 1) {
          const y = trunkBaseY + i;
          if (y >= WORLD_HEIGHT - 1) break;
          chunk.blocks[blockIndex(x, y, z)] = BLOCKS.LOG;
        }

        const crownY = trunkBaseY + trunkHeight - 1;
        for (let oy = -2; oy <= 2; oy += 1) {
          const radius = oy === 2 ? 1 : oy === -2 ? 1 : 2;
          for (let oz = -radius; oz <= radius; oz += 1) {
            for (let ox = -radius; ox <= radius; ox += 1) {
              if (ox === 0 && oz === 0 && oy <= 0) continue;
              const lx = x + ox;
              const ly = crownY + oy;
              const lz = z + oz;
              if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE) continue;
              if (ly < 0 || ly >= WORLD_HEIGHT) continue;
              const idx = blockIndex(lx, ly, lz);
              if (chunk.blocks[idx] === BLOCKS.AIR || chunk.blocks[idx] === BLOCKS.WATER) {
                chunk.blocks[idx] = BLOCKS.LEAVES;
              }
            }
          }
        }
      }
    }
  }

  function terrainInfo(x, z) {
    const continental = fbm(x * 0.045, z * 0.045);
    const hills = fbm(x * 0.018, z * 0.018);
    const detail = fbm(x * 0.11, z * 0.11);
    const moisture = (noise(x * 0.015 + 100, z * 0.015 - 40) + 1) * 0.5;
    const temperature = (noise(x * 0.013 - 90, z * 0.013 + 70) + 1) * 0.5;

    const height = Math.floor(11 + continental * 4 + hills * 3 + detail * 1.5);
    const waterLevel = 11;

    let top = BLOCKS.GRASS;
    let sub = BLOCKS.DIRT;
    if (height <= waterLevel + 1) {
      top = BLOCKS.SAND;
      sub = BLOCKS.SAND;
    } else if (temperature < 0.25 && moisture < 0.3) {
      top = BLOCKS.STONE;
      sub = BLOCKS.STONE;
    }

    return {
      height,
      waterLevel,
      top,
      sub,
    };
  }

  function createTextureAtlas() {
    const tileSize = 16;
    const cols = 6;
    const rows = 2;
    const width = tileSize * cols;
    const height = tileSize * rows;
    const data = new Uint8Array(width * height * 4);
    const tiles = {};

    const makeTile = (name, col, row, painter) => {
      painter(col * tileSize, row * tileSize, tileSize);
      const u0 = (col * tileSize + 0.5) / width;
      const v0 = (row * tileSize + 0.5) / height;
      const u1 = ((col + 1) * tileSize - 0.5) / width;
      const v1 = ((row + 1) * tileSize - 0.5) / height;
      tiles[name] = { u0, v0, u1, v1 };
    };

    const paintPixel = (x, y, color) => {
      const idx = (y * width + x) * 4;
      data[idx + 0] = color[0];
      data[idx + 1] = color[1];
      data[idx + 2] = color[2];
      data[idx + 3] = 255;
    };

    const paintTile = (x, y, size, base, accentA, accentB) => {
      for (let py = 0; py < size; py += 1) {
        for (let px = 0; px < size; px += 1) {
          const mix = hash(px + x * 13, py + y * 17);
          const color = mix > 0.8 ? accentA : mix > 0.55 ? accentB : base;
          paintPixel(x + px, y + py, color);
        }
      }
    };

    makeTile("grassTop", 0, 0, (x, y, s) => paintTile(x, y, s, [110, 180, 78], [96, 160, 62], [132, 206, 96]));
    makeTile("dirt", 1, 0, (x, y, s) => {
      paintTile(x, y, s, [132, 96, 60], [118, 84, 53], [149, 105, 66]);
      for (let py = 0; py < s; py += 3) {
        for (let px = 0; px < s; px += 5) {
          if ((px + py) % 2 === 0) paintPixel(x + px, y + py, [146, 104, 67]);
        }
      }
    });
    makeTile("stone", 2, 0, (x, y, s) => paintTile(x, y, s, [138, 145, 152], [116, 123, 132], [168, 174, 182]));
    makeTile("sand", 3, 0, (x, y, s) => paintTile(x, y, s, [220, 201, 145], [203, 184, 123], [237, 222, 163]));
    makeTile("logSide", 0, 1, (x, y, s) => {
      paintTile(x, y, s, [122, 81, 47], [101, 66, 38], [146, 101, 61]);
      for (let px = 0; px < s; px += 1) {
        if (px % 4 === 0) {
          for (let py = 0; py < s; py += 1) paintPixel(x + px, y + py, [88, 58, 33]);
        }
      }
    });
    makeTile("logEnd", 1, 1, (x, y, s) => {
      paintTile(x, y, s, [143, 98, 61], [118, 79, 46], [171, 121, 78]);
      const cx = x + s / 2;
      const cy = y + s / 2;
      for (let a = 0; a < Math.PI * 2; a += 0.06) {
        const px = Math.floor(cx + Math.cos(a) * (s * 0.28));
        const py = Math.floor(cy + Math.sin(a) * (s * 0.28));
        paintPixel(px, py, [85, 56, 31]);
      }
      for (let a = 0; a < Math.PI * 2; a += 0.08) {
        const px = Math.floor(cx + Math.cos(a) * (s * 0.12));
        const py = Math.floor(cy + Math.sin(a) * (s * 0.12));
        paintPixel(px, py, [92, 64, 37]);
      }
    });
    makeTile("leaves", 2, 1, (x, y, s) => paintTile(x, y, s, [91, 154, 72], [71, 126, 54], [118, 190, 93]));
    makeTile("water", 4, 0, (x, y, s) => {
      paintTile(x, y, s, [86, 158, 224], [72, 140, 214], [116, 198, 248]);
      for (let py = 1; py < s; py += 4) {
        for (let px = 0; px < s; px += 1) {
          if ((px + py) % 6 < 2) {
            paintPixel(x + px, y + py, [186, 241, 255]);
          }
        }
      }
    });
    makeTile("ironOre", 3, 1, (x, y, s) => {
      paintTile(x, y, s, [138, 145, 152], [116, 123, 132], [168, 174, 182]);
      for (let py = 1; py < s; py += 4) {
        for (let px = 1; px < s; px += 4) {
          if ((px + py) % 2 === 0) {
            paintPixel(x + px, y + py, [198, 118, 72]);
            if (px + 1 < s) paintPixel(x + px + 1, y + py, [168, 98, 62]);
          }
        }
      }
    });
    makeTile("craftingTable", 4, 1, (x, y, s) => {
      paintTile(x, y, s, [162, 110, 63], [136, 90, 50], [193, 138, 84]);
      for (let py = 0; py < s; py += 4) {
        for (let px = 0; px < s; px += 1) {
          paintPixel(x + px, y + py, [140, 98, 54]);
        }
      }
      for (let py = 5; py < 11; py += 1) {
        for (let px = 5; px < 11; px += 1) {
          if (px === 5 || px === 10 || py === 5 || py === 10) {
            paintPixel(x + px, y + py, [88, 60, 33]);
          }
        }
      }
    });
    makeTile("furnace", 5, 0, (x, y, s) => {
      paintTile(x, y, s, [112, 118, 124], [88, 94, 102], [145, 151, 158]);
      for (let py = 3; py < 13; py += 1) {
        for (let px = 3; px < 13; px += 1) {
          if (px === 3 || px === 12 || py === 3 || py === 12) {
            paintPixel(x + px, y + py, [56, 61, 68]);
          }
        }
      }
      for (let py = 6; py < 10; py += 1) {
        for (let px = 6; px < 10; px += 1) {
          paintPixel(x + px, y + py, [35, 39, 46]);
        }
      }
    });
    makeTile("planks", 5, 1, (x, y, s) => {
      paintTile(x, y, s, [187, 137, 82], [168, 121, 70], [208, 152, 92]);
      for (let py = 0; py < s; py += 4) {
        for (let px = 0; px < s; px += 1) {
          paintPixel(x + px, y + py, [140, 98, 54]);
        }
      }
    });
    tiles.missing = tiles.stone;

    const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    texture.needsUpdate = true;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    return { texture, tiles };
  }

  function queueFallingSandIfUnsupported(x, y, z) {
    if (y <= 0) return;
    if (isSolid(x, y - 1, z)) return;
    const existing = fallingSands.find((entry) => entry.x === x && entry.y === y && entry.z === z);
    if (existing) return;
    const block = getBlockType(x, y, z);
    if (block !== BLOCKS.SAND) return;
    setBlock(x, y, z, BLOCKS.AIR, true);
    fallingSands.push({
      x,
      y,
      z,
      vy: 0,
    });
  }

  function stepFallingSands(delta) {
    for (let i = fallingSands.length - 1; i >= 0; i -= 1) {
      const sand = fallingSands[i];
      sand.vy = Math.max(sand.vy - 24 * delta, -18);
      sand.y += sand.vy * delta;
      if (sand.y <= 0 || isSolid(sand.x, Math.floor(sand.y - 0.01), sand.z)) {
        const settleY = Math.max(0, Math.floor(sand.y));
        if (!isSolid(sand.x, settleY, sand.z)) {
          setBlock(sand.x, settleY, sand.z, BLOCKS.SAND, true);
        } else {
          setBlock(sand.x, Math.max(0, settleY + 1), sand.z, BLOCKS.SAND, true);
        }
        fallingSands.splice(i, 1);
      }
    }
  }

  function scanForUnsupportedSand(centerCX, centerCZ) {
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const chunk = chunks.get(chunkKey(centerCX + dx, centerCZ + dz));
        if (!chunk) continue;
        const baseX = chunk.cx * CHUNK_SIZE;
        const baseZ = chunk.cz * CHUNK_SIZE;
        for (let z = 0; z < CHUNK_SIZE; z += 1) {
          for (let x = 0; x < CHUNK_SIZE; x += 1) {
            for (let y = 1; y < WORLD_HEIGHT; y += 1) {
              const idx = blockIndex(x, y, z);
              if (chunk.blocks[idx] !== BLOCKS.SAND) continue;
              const wx = baseX + x;
              const wz = baseZ + z;
              if (!isSolid(wx, y - 1, wz)) {
                queueFallingSandIfUnsupported(wx, y, wz);
              }
            }
          }
        }
      }
    }
  }

  function maintainPlayerOnGround() {
    if (player.flyMode) return;
    // Only micro-snap while nearly grounded and essentially stationary.
    // Never snap during normal walking so edge movement feels natural.
    if (player.velocity.y < -1.6 || player.velocity.y > 0.12) return;
    const horizontalSpeed = Math.hypot(player.velocity.x, player.velocity.z);
    if (horizontalSpeed > 0.02) return;
    const feetY = player.position.y;
    const probeFrom = Math.floor(player.position.y + 0.08);
    const probeTo = Math.max(0, probeFrom - 2);
    const sampleYs = [
      Math.floor(player.position.x),
      Math.floor(player.position.x - PLAYER_RADIUS),
      Math.floor(player.position.x + PLAYER_RADIUS),
    ];
    const sampleZs = [
      Math.floor(player.position.z),
      Math.floor(player.position.z - PLAYER_RADIUS),
      Math.floor(player.position.z + PLAYER_RADIUS),
    ];
    let highest = -1;
    for (const sx of sampleYs) {
      for (const sz of sampleZs) {
        for (let y = probeFrom; y >= probeTo; y -= 1) {
          if (isSolid(sx, y, sz)) {
            highest = Math.max(highest, y);
            break;
          }
        }
      }
    }
    if (highest < 0) {
      return;
    }
    const centerX = Math.floor(player.position.x);
    const centerZ = Math.floor(player.position.z);
    // Do not snap if the player's center is already over empty space (edge step-off).
    if (!isSolid(centerX, highest, centerZ)) return;
    const expectedFeet = highest + 1;
    const snapDelta = expectedFeet - feetY;
    if (player.velocity.y <= 0 && snapDelta > 0.001 && snapDelta < 0.09) {
      player.position.y = expectedFeet + 0.001;
      player.velocity.y = 0;
      player.grounded = true;
    }
  }

  function applyEdits(chunk) {
    for (let y = 0; y < WORLD_HEIGHT; y += 1) {
      for (let z = 0; z < CHUNK_SIZE; z += 1) {
        for (let x = 0; x < CHUNK_SIZE; x += 1) {
          const wx = chunk.cx * CHUNK_SIZE + x;
          const wz = chunk.cz * CHUNK_SIZE + z;
          const key = `${wx},${y},${wz}`;
          if (edits.has(key)) {
            chunk.blocks[blockIndex(x, y, z)] = edits.get(key);
          }
        }
      }
    }
  }

  function saveEdits() {
    const raw = Array.from(edits.entries());
    localStorage.setItem(SAVE_KEY, JSON.stringify(raw));
  }

  function loadEdits() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      for (const [key, value] of parsed) edits.set(key, value);
    } catch {
      edits.clear();
    }
  }
}

const edits = new Map();

function chunkKey(cx, cz) {
  return `${cx},${cz}`;
}

function blockIndex(x, y, z) {
  return y * CHUNK_SIZE * CHUNK_SIZE + z * CHUNK_SIZE + x;
}

function mod(n, m) {
  return ((n % m) + m) % m;
}

function fbm(x, z) {
  return noise(x, z) * 0.65 + noise(x * 2.02, z * 2.02) * 0.25 + noise(x * 4.15, z * 4.15) * 0.1;
}

function noise(x, z) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const xf = x - x0;
  const zf = z - z0;
  const tl = hash(x0, z0);
  const tr = hash(x0 + 1, z0);
  const bl = hash(x0, z0 + 1);
  const br = hash(x0 + 1, z0 + 1);
  const u = fade(xf);
  const v = fade(zf);
  const top = lerp(tl, tr, u);
  const bottom = lerp(bl, br, u);
  return lerp(top, bottom, v) * 2 - 1;
}

function hash(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function fade(t) {
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function isCollisionSolidType(type) {
  return type !== BLOCKS.AIR && type !== BLOCKS.WATER;
}
