import * as THREE from 'three';

export const DEFAULT_CHARACTER = {
  skinColor: '#f3c6a5',
  face: 'happy',
  hairStyle: 'spiky',
  hairColor: '#2c1e16',
  accessory: 'none',
  outfitStyle: 'hoodie',
  shirtColor: '#38bdf8',
  pantsColor: '#1e293b',
  backGear: 'backpack',
  trail: 'default',
  headshotDataUrl: null,
};

export const SKIN_TONES = ['#fde2c8', '#f3c6a5', '#e0a984', '#c68652', '#8d5524', '#5c3818'];
export const HAIR_COLORS = ['#1e1b18', '#4a3121', '#b45309', '#facc15', '#dc2626', '#38bdf8', '#a855f7', '#e2e8f0'];
export const OUTFIT_COLORS = ['#38bdf8', '#ef4444', '#22c55e', '#f59e0b', '#a855f7', '#ec4899', '#f8fafc', '#1e293b'];
export const PANTS_COLORS = ['#1e293b', '#334155', '#1d4ed8', '#3f6212', '#7c2d12', '#111827'];

export const FACE_OPTIONS = [
  { id: 'happy', label: 'Happy' },
  { id: 'cool', label: 'Cool' },
  { id: 'determined', label: 'Focused' },
  { id: 'wink', label: 'Wink' },
  { id: 'surprised', label: 'Whoa!' },
];

export const HAIR_STYLES = [
  { id: 'spiky', label: 'Spiky' },
  { id: 'bob', label: 'Classic' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'curly', label: 'Curly' },
  { id: 'mohawk', label: 'Mohawk' },
  { id: 'bald', label: 'None' },
];

export const ACCESSORIES = [
  { id: 'none', label: 'None' },
  { id: 'cap', label: 'Cap' },
  { id: 'shades', label: 'Shades' },
  { id: 'headphones', label: 'Headphones' },
];

export const OUTFIT_STYLES = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'sporty', label: 'Jersey' },
  { id: 'explorer', label: 'Explorer' },
  { id: 'casual', label: 'Tee' },
];

export const TRAILS = [
  { id: 'default', label: 'Default' },
  { id: 'fire', label: 'Fire' },
  { id: 'neon', label: 'Neon' },
  { id: 'rainbow', label: 'Rainbow' },
  { id: 'ice', label: 'Ice' },
  { id: 'toxic', label: 'Toxic' },
  { id: 'galaxy', label: 'Galaxy' },
  { id: 'shadow', label: 'Shadow' },
  { id: 'gold', label: 'Gold' },
];

export const BACK_GEARS = [
  { id: 'none', label: 'None' },
  { id: 'backpack', label: 'Backpack' },
  { id: 'jetpack', label: 'Jetpack' },
  { id: 'cape', label: 'Cape' },
];

function createFaceTexture(faceId, skinColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle cheek blush
  ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
  ctx.beginPath();
  ctx.ellipse(68, 154, 22, 12, 0, 0, Math.PI * 2);
  ctx.ellipse(188, 154, 22, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  const drawEye = (x, y, wink = false) => {
    if (wink) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(x, y + 6, 16, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      return;
    }
    // White sclera
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x, y, 18, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    // Iris
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 11, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    // Catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - 4, y - 5, 4.5, 0, Math.PI * 2);
    ctx.fill();
  };

  drawEye(88, 112, false);
  drawEye(168, 112, faceId === 'wink');

  // Eyebrows
  ctx.strokeStyle = '#271c15';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  if (faceId === 'determined') {
    ctx.beginPath();
    ctx.moveTo(68, 82);
    ctx.lineTo(106, 92);
    ctx.moveTo(188, 82);
    ctx.lineTo(150, 92);
    ctx.stroke();
  } else if (faceId === 'surprised') {
    ctx.beginPath();
    ctx.arc(88, 84, 18, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(168, 84, 18, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(70, 84);
    ctx.lineTo(106, 82);
    ctx.moveTo(150, 82);
    ctx.lineTo(186, 84);
    ctx.stroke();
  }

  // Subtle nose
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.ellipse(128, 142, 7, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Mouth
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  if (faceId === 'happy' || faceId === 'wink') {
    ctx.beginPath();
    ctx.arc(128, 166, 28, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (faceId === 'cool') {
    ctx.beginPath();
    ctx.moveTo(106, 178);
    ctx.quadraticCurveTo(132, 184, 152, 170);
    ctx.stroke();
  } else if (faceId === 'determined') {
    ctx.beginPath();
    ctx.moveTo(108, 178);
    ctx.lineTo(148, 176);
    ctx.stroke();
  } else if (faceId === 'surprised') {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(128, 178, 14, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeadshotTexture(dataUrl, skinColor, onReady) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const img = new Image();
  img.onload = () => {
    ctx.fillStyle = skinColor;
    ctx.fillRect(0, 0, 256, 256);

    // Center-crop square from uploaded headshot and clip into soft oval
    const size = Math.min(img.width, img.height);
    const sx = (img.width - size) / 2;
    const sy = (img.height - size) / 2;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(128, 128, 108, 114, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, sx, sy, size, size, 16, 10, 224, 236);
    ctx.restore();

    // Soft skin-tone edge blend
    const grad = ctx.createRadialGradient(128, 128, 78, 128, 128, 118);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, skinColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    tex.needsUpdate = true;
    if (onReady) onReady();
  };
  img.src = dataUrl;
  return tex;
}

export class ObbyCharacter {
  constructor(config = DEFAULT_CHARACTER) {
    this.config = { ...DEFAULT_CHARACTER, ...config };
    this.root = new THREE.Group();
    this.rig = new THREE.Group();
    this.root.add(this.rig);

    this.animTime = 0;
    this.build();
  }

  setConfig(nextConfig) {
    this.config = { ...this.config, ...nextConfig };
    this.build();
  }

  build() {
    while (this.rig.children.length > 0) {
      this.rig.remove(this.rig.children[0]);
    }

    const c = this.config;
    const skinMat = new THREE.MeshStandardMaterial({ color: c.skinColor, roughness: 0.62, metalness: 0.04 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: c.shirtColor, roughness: 0.58, metalness: 0.06 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: c.pantsColor, roughness: 0.72, metalness: 0.05 });
    const hairMat = new THREE.MeshStandardMaterial({ color: c.hairColor, roughness: 0.55, metalness: 0.08 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const accentMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.4, metalness: 0.25 });

    // Torso (height ~0.72, centered around y=1.18)
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 1.18, 0);
    this.rig.add(this.torsoGroup);

    const torsoGeo = new THREE.CylinderGeometry(0.32, 0.28, 0.68, 16);
    torsoGeo.scale(1.12, 1, 0.72);
    const torsoMesh = new THREE.Mesh(torsoGeo, shirtMat);
    torsoMesh.castShadow = true;
    this.torsoGroup.add(torsoMesh);

    // Outfit details
    if (c.outfitStyle === 'hoodie') {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.065, 10, 20), shirtMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.32, -0.02);
      this.torsoGroup.add(collar);

      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.06), shirtMat);
      pocket.position.set(0, -0.18, 0.21);
      this.torsoGroup.add(pocket);
    } else if (c.outfitStyle === 'sporty') {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.66, 0.48), shoeMat);
      stripe.position.set(0, 0, 0);
      this.torsoGroup.add(stripe);
    } else if (c.outfitStyle === 'explorer') {
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.295, 0.295, 0.09, 16), darkMat);
      belt.scale.set(1.12, 1, 0.74);
      belt.position.set(0, -0.26, 0);
      this.torsoGroup.add(belt);

      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.06), accentMat);
      buckle.position.set(0, -0.26, 0.22);
      this.torsoGroup.add(buckle);
    }

    // Back Gear
    if (c.backGear === 'backpack') {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.22), accentMat);
      pack.position.set(0, 0.02, -0.27);
      pack.castShadow = true;
      this.torsoGroup.add(pack);
    } else if (c.backGear === 'jetpack') {
      [-0.12, 0.12].forEach((x) => {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.44, 12), shoeMat);
        tank.position.set(x, 0.02, -0.27);
        tank.castShadow = true;
        this.torsoGroup.add(tank);
        const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 12), darkMat);
        nozzle.position.set(x, -0.24, -0.27);
        this.torsoGroup.add(nozzle);
      });
    } else if (c.backGear === 'cape') {
      const capeMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.7, side: THREE.DoubleSide });
      this.cape = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.78, 0.04), capeMat);
      this.cape.position.set(0, -0.06, -0.26);
      this.cape.rotation.x = 0.14;
      this.cape.castShadow = true;
      this.torsoGroup.add(this.cape);
    }

    // Neck & Head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.14, 12), skinMat);
    neck.position.set(0, 0.39, 0);
    this.torsoGroup.add(neck);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.68, 0);
    this.torsoGroup.add(this.headGroup);

    // Sculpted rounded head (Roblox meets realistic)
    const headGeo = new THREE.CylinderGeometry(0.27, 0.25, 0.42, 24);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    const headTop = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), skinMat);
    headTop.position.y = 0.21;
    headTop.scale.y = 0.55;
    this.headGroup.add(headTop);

    const headBottom = new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skinMat);
    headBottom.position.y = -0.21;
    headBottom.scale.y = 0.35;
    this.headGroup.add(headBottom);

    // Ears
    [-0.26, 0.26].forEach((x) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), skinMat);
      ear.scale.set(0.55, 1, 0.8);
      ear.position.set(x, 0, 0);
      this.headGroup.add(ear);
    });

    // Face / Headshot curved front decal
    const faceTex = c.headshotDataUrl
      ? createHeadshotTexture(c.headshotDataUrl, c.skinColor)
      : createFaceTexture(c.face, c.skinColor);
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.6,
      metalness: 0.02,
      transparent: true,
    });
    const faceGeo = new THREE.CylinderGeometry(0.273, 0.253, 0.38, 24, 1, true, -Math.PI * 0.36, Math.PI * 0.72);
    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
    this.headGroup.add(faceMesh);

    // Hair
    this.buildHair(hairMat, c.hairStyle);

    // Accessories
    if (c.accessory === 'cap') {
      const capMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.55 });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.295, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
      dome.position.y = 0.16;
      this.headGroup.add(dome);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.035, 18, 1, false, -Math.PI * 0.35, Math.PI * 0.7), capMat);
      brim.position.set(0, 0.16, 0.12);
      brim.rotation.x = 0.12;
      this.headGroup.add(brim);
    } else if (c.accessory === 'shades') {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.06), darkMat);
      frame.position.set(0, 0.04, 0.26);
      this.headGroup.add(frame);
    } else if (c.accessory === 'headphones') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 10, 24, Math.PI), darkMat);
      band.position.set(0, 0.12, 0);
      this.headGroup.add(band);
      [-0.3, 0.3].forEach((x) => {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 14), accentMat);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(x, 0.02, 0);
        this.headGroup.add(cup);
      });
    }

    // Arms (left & right pivots at shoulders)
    this.leftArm = this.createArm(-0.42, shirtMat, skinMat);
    this.rightArm = this.createArm(0.42, shirtMat, skinMat);
    this.torsoGroup.add(this.leftArm, this.rightArm);

    // Legs (left & right pivots at hips)
    this.leftLeg = this.createLeg(-0.16, pantsMat, shoeMat);
    this.rightLeg = this.createLeg(0.16, pantsMat, shoeMat);
    this.rig.add(this.leftLeg, this.rightLeg);
  }

  buildHair(hairMat, style) {
    if (style === 'bald') return;
    if (style === 'spiky') {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.285, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
      cap.position.y = 0.15;
      this.headGroup.add(cap);
      const spikes = [
        [0, 0.42, 0.05, 0.2, 0],
        [-0.14, 0.38, 0.02, 0.1, 0.35],
        [0.14, 0.38, 0.02, 0.1, -0.35],
        [0, 0.36, -0.14, -0.4, 0],
      ];
      spikes.forEach(([x, y, z, rx, rz]) => {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 8), hairMat);
        cone.position.set(x, y, z);
        cone.rotation.set(rx, 0, rz);
        this.headGroup.add(cone);
      });
    } else if (style === 'bob') {
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.295, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
      top.position.y = 0.14;
      this.headGroup.add(top);
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.32, 18, 1, false, Math.PI * 0.45, Math.PI * 1.1), hairMat);
      back.position.y = 0.02;
      this.headGroup.add(back);
    } else if (style === 'ponytail') {
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.29, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
      top.position.y = 0.15;
      this.headGroup.add(top);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.28, 8, 12), hairMat);
      tail.position.set(0, 0.08, -0.32);
      tail.rotation.x = -0.45;
      this.headGroup.add(tail);
    } else if (style === 'curly') {
      for (let i = 0; i < 9; i++) {
        const angle = (i / 9) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), hairMat);
        puff.position.set(Math.cos(angle) * 0.19, 0.24 + (i % 2) * 0.06, Math.sin(angle) * 0.19);
        this.headGroup.add(puff);
      }
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), hairMat);
      crown.position.set(0, 0.33, 0);
      this.headGroup.add(crown);
    } else if (style === 'mohawk') {
      for (let z = -0.18; z <= 0.18; z += 0.12) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.12), hairMat);
        fin.position.set(0, 0.36, z);
        this.headGroup.add(fin);
      }
    }
  }

  createArm(xOffset, shirtMat, skinMat) {
    const group = new THREE.Group();
    group.position.set(xOffset, 0.24, 0);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), shirtMat);
    group.add(shoulder);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.095, 0.28, 12), shirtMat);
    sleeve.position.y = -0.14;
    sleeve.castShadow = true;
    group.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.28, 12), skinMat);
    forearm.position.y = -0.38;
    forearm.castShadow = true;
    group.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), skinMat);
    hand.position.y = -0.54;
    group.add(hand);

    return group;
  }

  createLeg(xOffset, pantsMat, shoeMat) {
    const group = new THREE.Group();
    group.position.set(xOffset, 0.84, 0);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.105, 0.64, 14), pantsMat);
    leg.position.y = -0.32;
    leg.castShadow = true;
    group.add(leg);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.16, 0.32), shoeMat);
    shoe.position.set(0, -0.74, 0.04);
    shoe.castShadow = true;
    group.add(shoe);

    return group;
  }

  updateAnimation(dt, state, facingDir = 1) {
    this.animTime += dt;
    // Rotate character smoothly toward facing direction (along X axis: +X = +PI/2, -X = -PI/2)
    const targetRotY = state === 'idle' ? facingDir * 0.45 : (facingDir > 0 ? Math.PI / 2 : -Math.PI / 2);
    this.rig.rotation.y += (targetRotY - this.rig.rotation.y) * Math.min(1, dt * 14);

    // Reset transforms smoothly
    let armSwing = 0;
    let legSwing = 0;
    let torsoLean = 0;
    let bobY = 0;
    let rigRotX = 0;
    let rigRotZ = 0;
    let rigPosY = 0;

    if (state === 'idle') {
      bobY = Math.sin(this.animTime * 2.5) * 0.025;
      armSwing = Math.sin(this.animTime * 2.5) * 0.06;
    } else if (state === 'walk') {
      const f = 9;
      legSwing = Math.sin(this.animTime * f) * 0.65;
      armSwing = -legSwing * 0.85;
      bobY = Math.abs(Math.sin(this.animTime * f)) * 0.05;
      torsoLean = 0.08;
    } else if (state === 'run') {
      const f = 15;
      legSwing = Math.sin(this.animTime * f) * 1.05;
      armSwing = -legSwing * 1.05;
      bobY = Math.abs(Math.sin(this.animTime * f)) * 0.09;
      torsoLean = 0.24;
    } else if (state === 'jump') {
      legSwing = 0.45;
      armSwing = -1.2;
      torsoLean = -0.05;
    } else if (state === 'fall') {
      legSwing = -0.25;
      armSwing = -1.5;
      torsoLean = 0.08;
    } else if (state === 'wallSlide') {
      legSwing = 0.2;
      armSwing = -1.7;
      torsoLean = -0.12;
    } else if (state === 'climb') {
      const f = 10;
      legSwing = Math.sin(this.animTime * f) * 0.55;
      armSwing = Math.sin(this.animTime * f + Math.PI) * 0.9 - 1.4;
    } else if (state === 'slide') {
      rigPosY = -0.45;
      torsoLean = -0.78;
      legSwing = 0.95;
      armSwing = 0.65;
    } else if (state === 'vault') {
      rigPosY = 0.12;
      torsoLean = 0.72;
      legSwing = -0.85;
      armSwing = 1.15;
    } else if (state === 'wallRun') {
      const f = 16;
      legSwing = Math.sin(this.animTime * f) * 1.0;
      armSwing = -legSwing * 0.95;
      bobY = Math.abs(Math.sin(this.animTime * f)) * 0.08;
      torsoLean = 0.22;
      rigRotZ = facingDir * 0.28;
    } else if (state === 'roll') {
      rigPosY = 0.55;
      rigRotX = this.animTime * 16;
      torsoLean = 0.9;
      legSwing = 0.9;
      armSwing = 0.85;
    } else if (state === 'airDash') {
      torsoLean = 0.85;
      legSwing = -0.65;
      armSwing = 1.25;
    } else if (state === 'zipline' || state === 'hang') {
      const f = 8;
      armSwing = -2.85 + Math.sin(this.animTime * f) * 0.12;
      legSwing = Math.sin(this.animTime * f) * (state === 'hang' ? 0.35 : 0.15);
      torsoLean = state === 'zipline' ? 0.18 : 0.05;
    } else if (state === 'swing') {
      armSwing = -2.75;
      legSwing = 0.45;
      torsoLean = -0.15;
    }

    this.rig.position.y = rigPosY;
    this.rig.rotation.x = rigRotX;
    this.rig.rotation.z = rigRotZ;
    this.torsoGroup.position.y = 1.18 + bobY;
    this.torsoGroup.rotation.x = torsoLean;

    this.leftLeg.rotation.x = legSwing;
    this.rightLeg.rotation.x = -legSwing;
    this.leftArm.rotation.x = armSwing;
    this.rightArm.rotation.x = state === 'zipline' || state === 'hang' || state === 'swing' ? armSwing : -armSwing;

    if (this.cape) {
      this.cape.rotation.x = 0.16 + (state === 'run' || state === 'wallRun' || state === 'airDash' ? 0.45 : 0.08) + Math.sin(this.animTime * 8) * 0.06;
    }
  }
}
