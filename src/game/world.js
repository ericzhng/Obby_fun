// Level geometry: building and disposing meshes, and animating platforms.
import * as THREE from 'three';

export class WorldMethods {
  buildLevelGeometry(lvl) {
    this.disposeGroup(this.levelGroup);
    while (this.levelGroup.children.length > 0) {
      this.levelGroup.remove(this.levelGroup.children[0]);
    }
    // Drop leftover particles from the previous run (their geometry/materials are shared)
    while (this.particleGroup.children.length > 0) {
      this.particleGroup.remove(this.particleGroup.children[0]);
    }
    this.particles = [];
    this.colliders = [];
    this.ladders = [];
    this.spinners = [];
    this.checkpointMeshes = [];
    this.clueMeshes = [];
    this.coinMeshes = [];
    this.djOrbs = [];
    this.finishMesh = null;
    this.lavaMesh = null;

    if (lvl.lava) {
      const lava = new THREE.Mesh(
        new THREE.PlaneGeometry(600, 60),
        new THREE.MeshBasicMaterial({ color: '#f97316' })
      );
      lava.rotation.x = -Math.PI / 2;
      lava.position.set(110, lvl.voidY + 5, 0);
      this.lavaMesh = lava;
      this.levelGroup.add(lava);
    }

    // Decorative distant clouds / mountains
    const bgMat = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.28, roughness: 1 });
    for (let i = -10; i <= 135; i += 14) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(2.5 + (i % 3), 10, 8), bgMat);
      puff.position.set(i, 12 + (i % 5) * 2.5, -18 - (i % 4) * 3);
      puff.scale.set(1.8, 0.8, 1);
      this.levelGroup.add(puff);
    }

    lvl.platforms.forEach((p) => {
      if (p.type === 'djump') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const core = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.4, 0),
          new THREE.MeshStandardMaterial({ color: '#67e8f9', emissive: '#06b6d4', emissiveIntensity: 0.9, roughness: 0.2 })
        );
        const shell = new THREE.Mesh(
          new THREE.SphereGeometry(0.72, 16, 12),
          new THREE.MeshBasicMaterial({ color: '#a5f3fc', transparent: true, opacity: 0.25 })
        );
        group.add(core, shell);
        this.levelGroup.add(group);
        this.djOrbs.push({ x: p.x, y: p.y, group, core, cooldown: 0 });
        return;
      }

      if (p.type === 'checkpoint') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.9, 1.0, 0.16, 18),
          new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.4 })
        );
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 2.2, 10),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.4 })
        );
        pole.position.set(0.6, 1.1, -0.7);
        const flagMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#7f1d1d', emissiveIntensity: 0.35 });
        const flag = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.48, 0.06), flagMat);
        flag.position.set(1.02, 1.9, -0.7);
        group.add(pad, pole, flag);
        this.levelGroup.add(group);
        this.checkpointMeshes.push({ id: p.id, x: p.x, y: p.y, pad, flagMat });
        return;
      }

      if (p.type === 'finish') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const archMat = new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.4, metalness: 0.5, roughness: 0.25 });
        const leftP = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 12), archMat);
        leftP.position.set(-1.3, 1.8, 0);
        const rightP = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 12), archMat);
        rightP.position.set(1.3, 1.8, 0);
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 0.5), archMat);
        topBar.position.set(0, 3.6, 0);

        const portalMat = new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.45, side: THREE.DoubleSide });
        const portal = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.3), portalMat);
        portal.position.set(0, 1.75, 0);
        group.add(leftP, rightP, topBar, portal);
        this.levelGroup.add(group);
        this.finishMesh = { x: p.x, y: p.y, group, portal };
        return;
      }

      if (p.type === 'spinner') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.28, 0.6, 14),
          new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6 })
        );
        const bar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, p.radius * 2, 12),
          new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.8 })
        );
        bar.rotation.z = Math.PI / 2;
        group.add(hub, bar);
        this.levelGroup.add(group);
        this.spinners.push({ x: p.x, y: p.y, radius: p.radius, speed: p.speed, angle: 0, group });
        return;
      }

      if (p.type === 'ladder') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const railMat = new THREE.MeshStandardMaterial({ color: p.color || '#f59e0b', roughness: 0.45 });
        const leftRail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, p.h, 10), railMat);
        leftRail.position.set(-p.w * 0.42, 0, 0);
        const rightRail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, p.h, 10), railMat);
        rightRail.position.set(p.w * 0.42, 0, 0);
        group.add(leftRail, rightRail);

        const rungs = Math.floor(p.h / 0.75);
        for (let i = 0; i < rungs; i++) {
          const ry = -p.h / 2 + 0.4 + i * 0.75;
          const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, p.w * 0.85, 8), railMat);
          rung.rotation.z = Math.PI / 2;
          rung.position.set(0, ry, 0);
          group.add(rung);
        }
        this.levelGroup.add(group);
        this.ladders.push({ x: p.x, y: p.y, w: p.w, h: p.h });
        return;
      }

      // Standard / Moving / Bounce / WallJump / Hazard / Timed / Ice / Conveyor / Crumble / Speed
      const isHazard = p.type === 'hazard';
      const isBounce = p.type === 'bounce';
      const isWall = p.type === 'walljump';
      const isTimed = p.type === 'timed' || p.type === 'crumble';
      const mk = (map) =>
        new THREE.MeshStandardMaterial({
          color: isHazard ? '#ef4444' : p.color || '#38bdf8',
          roughness: isHazard ? 0.3 : p.type === 'ice' ? 0.1 : 0.55,
          metalness: isWall ? 0.2 : 0.08,
          emissive: isHazard ? '#b91c1c' : isBounce ? '#9d174d' : p.type === 'speed' ? '#ca8a04' : '#000000',
          emissiveIntensity: isHazard ? 0.7 : isBounce ? 0.4 : p.type === 'speed' ? 0.6 : 0,
          transparent: isTimed || p.type === 'ice',
          opacity: p.type === 'ice' ? 0.85 : 1,
          map: map || null,
        });
      const mat = mk(null);
      let materials = mat;
      if (!isHazard && !isWall && p.w >= 2 && p.h >= 0.8) {
        // Roblox-style studs on the top face
        const tex = this.getStudTexture(
          Math.max(1, Math.round(p.w / 1.2)),
          Math.max(1, Math.round((p.d || 3.6) / 1.2))
        );
        const top = mk(tex);
        materials = [mat, mat, top, mat, mat, mat];
        mat.userData.linked = top; // keep fading materials in sync
      }

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d || 3.6), materials);
      mesh.position.set(p.x, p.y, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.levelGroup.add(mesh);

      if (p.type === 'conveyor') {
        const arrowMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
        for (let ax = -p.w / 2 + 0.8; ax < p.w / 2 - 0.4; ax += 1.4) {
          const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 3), arrowMat);
          arrow.rotation.z = p.speed > 0 ? -Math.PI / 2 : Math.PI / 2;
          arrow.position.set(ax, p.h / 2 + 0.05, 0);
          arrow.scale.set(1, 1, 0.25);
          mesh.add(arrow);
        }
      }

      if (isWall) {
        // Add glowing grip chevrons on wall-jump sides
        const stripeMat = new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#ca8a04', emissiveIntensity: 0.4 });
        for (let sy = -p.h / 2 + 1; sy < p.h / 2 - 0.5; sy += 1.6) {
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.06, 0.22, (p.d || 3.6) * 0.75), stripeMat);
          stripe.position.set(0, sy, 0);
          mesh.add(stripe);
        }
      }

      this.colliders.push({
        ...p,
        baseX: p.x,
        baseY: p.y,
        dx: 0,
        dy: 0,
        solid: true,
        mesh,
        mat,
        crumbleState: 'idle',
        crumbleTimer: 0,
      });
    });

    // Clues
    lvl.clues.forEach((clue) => {
      const group = new THREE.Group();
      group.position.set(clue.x, clue.y, 0);
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#eab308', emissiveIntensity: 0.75, roughness: 0.2 })
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.05, 8, 24),
        new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.6 })
      );
      group.add(crystal, ring);
      this.levelGroup.add(group);
      this.clueMeshes.push({ ...clue, group, crystal, ring, found: false });
    });

    // Coins: explicit list, or auto-placed on wide static platforms
    const coinList =
      lvl.coins ||
      lvl.platforms
        .filter((p) => p.type === 'platform' && p.w >= 4)
        .map((p) => ({ x: p.x, y: p.y + p.h / 2 + 1.3 }));
    const coinGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 18);
    const coinMat = new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#d97706', emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.25 });
    coinList.forEach((c) => {
      const m = new THREE.Mesh(coinGeo, coinMat);
      m.rotation.x = Math.PI / 2;
      const g = new THREE.Group();
      g.position.set(c.x, c.y, 0);
      g.add(m);
      this.levelGroup.add(g);
      this.coinMeshes.push({ x: c.x, y: c.y, group: g, coin: m, taken: false });
    });
  }

  // One texture per repeat size, shared by every platform and kept across level loads.
  getStudTexture(rx, ry) {
    const key = `${rx}x${ry}`;
    let tex = this.studTexCache.get(key);
    if (!tex) {
      tex = this.studTex.clone();
      tex.needsUpdate = true;
      tex.repeat.set(rx, ry);
      this.studTexCache.set(key, tex);
    }
    return tex;
  }

  // Free GPU resources of everything in a group (textures are shared/cached, so left alone).
  disposeGroup(group) {
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const m = o.material;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else if (m) m.dispose();
    });
  }

  makeStudTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.arc(34, 35, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(32, 32, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  resetCrumbles() {
    for (const c of this.colliders) {
      if (c.type !== 'crumble') continue;
      c.crumbleState = 'idle';
      c.solid = true;
      c.mesh.visible = true;
      c.mesh.position.set(c.x, c.y, 0);
      this.setOpacity(c, 1);
    }
  }

  setOpacity(c, o) {
    c.mat.opacity = o;
    if (c.mat.userData.linked) c.mat.userData.linked.opacity = o;
  }

  updatePlatforms(dt) {
    // Update moving & timed platforms
    for (const c of this.colliders) {
      c.dx = 0;
      c.dy = 0;
      if (c.type === 'moving') {
        const prevX = c.x;
        const prevY = c.y;
        const s = Math.sin(this.levelTime * (c.speed || 1.5));
        c.x = c.baseX + s * (c.moveX || 0);
        c.y = c.baseY + s * (c.moveY || 0);
        c.dx = c.x - prevX;
        c.dy = c.y - prevY;
        c.mesh.position.set(c.x, c.y, 0);
      } else if (c.type === 'timed') {
        const period = c.period || 3.0;
        const t = ((this.levelTime + (c.phase || 0)) % period) / period;
        if (t < 0.65) {
          c.solid = true;
          this.setOpacity(c, 1);
        } else if (t < 0.8) {
          c.solid = true;
          this.setOpacity(c, 0.4 + 0.4 * Math.sin(this.levelTime * 35));
        } else {
          c.solid = false;
          this.setOpacity(c, 0.14);
        }
      } else if (c.type === 'crumble') {
        if (c.crumbleState === 'idle') {
          if (this.standingPlatform === c) {
            c.crumbleState = 'shaking';
            c.crumbleTimer = 0.55;
          }
        } else if (c.crumbleState === 'shaking') {
          c.crumbleTimer -= dt;
          c.mesh.position.set(c.x + (Math.random() - 0.5) * 0.12, c.y + (Math.random() - 0.5) * 0.08, 0);
          if (c.crumbleTimer <= 0) {
            c.crumbleState = 'fallen';
            c.crumbleTimer = 3.2;
            c.solid = false;
            this.spawnBurst(c.x, c.y, '#fdba74', 6);
          }
        } else {
          c.crumbleTimer -= dt;
          c.mesh.position.y -= 14 * dt * Math.min(1, 3.2 - c.crumbleTimer + 0.2);
          c.mesh.visible = c.crumbleTimer > 2.4;
          if (c.crumbleTimer <= 0) {
            c.crumbleState = 'idle';
            c.solid = true;
            c.mesh.visible = true;
            c.mesh.position.set(c.x, c.y, 0);
          }
        }
      }
    }
  }
}
