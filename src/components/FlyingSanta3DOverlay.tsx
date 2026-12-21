import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface FlyingSanta3DOverlayProps {
  active: boolean;
  flightKey: number;
  withSound?: boolean;
  onComplete: () => void;
}

interface ReindeerRig {
  group: THREE.Group;
  neckPivot: THREE.Group;
  legs: {
    fl: { hip: THREE.Group; knee: THREE.Group };
    fr: { hip: THREE.Group; knee: THREE.Group };
    bl: { hip: THREE.Group; knee: THREE.Group };
    br: { hip: THREE.Group; knee: THREE.Group };
  };
  tail: THREE.Mesh;
  baseOffset: THREE.Vector3;
  phase: number;
  collarAnchor: THREE.Object3D;
}

interface DustParticle {
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

const FLIGHT_DURATION_SEC = 13.5;

// Gentle procedural sleigh jingle-bells synthesizer (zero external audio files)
export function playSleighJingleBells() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const bellRing = (startOffset: number, intensity = 0.055) => {
      const freqs = [2637, 3136, 3520, 4186, 5274];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f + (Math.random() - 0.5) * 45, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(intensity / (idx + 1.4), now + startOffset + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + 0.28 + idx * 0.04);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + 0.45);
      });
    };

    // Classic sleigh gallop chime pattern: ding-ding-ding, ding-ding-ding
    [0.0, 0.24, 0.48, 0.96, 1.2, 1.44, 1.92, 2.28, 2.64, 3.12, 3.36, 3.6].forEach((t, i) => {
      bellRing(t, i % 3 === 2 ? 0.068 : 0.042);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 4500);
  } catch {}
}

function createSparkleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.28, 'rgba(253, 230, 138, 0.92)');
  grad.addColorStop(0.6, 'rgba(251, 191, 36, 0.35)');
  grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSleighMaterials() {
  return {
    crimsonLacquer: new THREE.MeshPhysicalMaterial({
      color: 0x9e1120,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 0.85,
      clearcoatRoughness: 0.18,
    }),
    goldMetal: new THREE.MeshPhysicalMaterial({
      color: 0xf4c44e,
      roughness: 0.18,
      metalness: 0.96,
      envMapIntensity: 1.35,
    }),
    darkWood: new THREE.MeshStandardMaterial({
      color: 0x451a03,
      roughness: 0.65,
      metalness: 0.08,
    }),
    velvetRed: new THREE.MeshPhysicalMaterial({
      color: 0xc81e1e,
      roughness: 0.78,
      metalness: 0.02,
      sheen: 0.85,
      sheenColor: new THREE.Color(0xff8080),
      sheenRoughness: 0.55,
    }),
    plushFur: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.92,
      metalness: 0.0,
    }),
    leatherDark: new THREE.MeshStandardMaterial({
      color: 0x1e1410,
      roughness: 0.42,
      metalness: 0.15,
    }),
    leatherBrown: new THREE.MeshStandardMaterial({
      color: 0x5c3416,
      roughness: 0.55,
      metalness: 0.08,
    }),
    skin: new THREE.MeshStandardMaterial({
      color: 0xf3c2a4,
      roughness: 0.58,
      metalness: 0.0,
    }),
    cheek: new THREE.MeshStandardMaterial({
      color: 0xef8378,
      roughness: 0.65,
      metalness: 0.0,
    }),
    eye: new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.2,
    }),
    sackFabric: new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      roughness: 0.88,
      metalness: 0.0,
    }),
    deerFur: new THREE.MeshPhysicalMaterial({
      color: 0x6b4426,
      roughness: 0.82,
      metalness: 0.02,
      sheen: 0.55,
      sheenColor: new THREE.Color(0xa67449),
    }),
    deerBelly: new THREE.MeshStandardMaterial({
      color: 0xd8c3a5,
      roughness: 0.88,
      metalness: 0.0,
    }),
    antler: new THREE.MeshStandardMaterial({
      color: 0xc2b29a,
      roughness: 0.62,
      metalness: 0.05,
    }),
    hoof: new THREE.MeshStandardMaterial({
      color: 0x1a1512,
      roughness: 0.35,
      metalness: 0.15,
    }),
    noseDark: new THREE.MeshStandardMaterial({
      color: 0x171210,
      roughness: 0.25,
      metalness: 0.12,
    }),
    noseRudolf: new THREE.MeshStandardMaterial({
      color: 0xff2233,
      emissive: 0xff1e2d,
      emissiveIntensity: 2.6,
      roughness: 0.2,
      metalness: 0.1,
    }),
    lanternGlow: new THREE.MeshBasicMaterial({ color: 0xffe484 }),
    reinsMat: new THREE.MeshStandardMaterial({
      color: 0xd9a043,
      roughness: 0.38,
      metalness: 0.45,
    }),
    giftColors: [
      new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.42, metalness: 0.1 }),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4, metalness: 0.15 }),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.55 }),
      new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.42, metalness: 0.1 }),
    ],
  };
}

function buildSleigh(mats: ReturnType<typeof buildSleighMaterials>, glowTex: THREE.CanvasTexture) {
  const sleigh = new THREE.Group();
  const swingingBells: THREE.Group[] = [];

  // Curved golden runners (left & right) using CatmullRomCurve3 + TubeGeometry
  const makeRunner = (zOffset: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.3, 0.22, zOffset),
      new THREE.Vector3(-1.85, 0.0, zOffset),
      new THREE.Vector3(0.0, 0.0, zOffset),
      new THREE.Vector3(1.55, 0.04, zOffset),
      new THREE.Vector3(2.25, 0.34, zOffset),
      new THREE.Vector3(2.58, 0.88, zOffset),
      new THREE.Vector3(2.38, 1.24, zOffset),
      new THREE.Vector3(2.08, 1.12, zOffset),
    ]);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.075, 10, false), mats.goldMetal);
    mesh.castShadow = true;
    return mesh;
  };
  sleigh.add(makeRunner(-0.78), makeRunner(0.78));

  // Runner strut supports & horizontal crossbars
  [-1.2, 0.0, 1.1].forEach((x) => {
    [-0.78, 0.78].forEach((z) => {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.62, 8), mats.goldMetal);
      strut.position.set(x, 0.32, z);
      sleigh.add(strut);
    });
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.56, 8), mats.darkWood);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(x, 0.56, 0);
    sleigh.add(crossbar);
  });

  // Curved sleigh hull side panels (ExtrudeGeometry with smooth bevels)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.75, 0.58);
  hullShape.bezierCurveTo(-1.88, 1.28, -1.65, 1.72, -1.08, 1.78);
  hullShape.bezierCurveTo(-0.72, 1.8, -0.58, 1.22, -0.1, 1.18);
  hullShape.lineTo(0.85, 1.16);
  hullShape.bezierCurveTo(1.38, 1.18, 1.65, 1.48, 1.88, 1.66);
  hullShape.bezierCurveTo(2.05, 1.76, 2.15, 1.46, 1.84, 1.05);
  hullShape.bezierCurveTo(1.52, 0.68, 1.08, 0.56, 0.5, 0.56);
  hullShape.lineTo(-1.75, 0.58);

  const sideGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  const leftSide = new THREE.Mesh(sideGeo, mats.crimsonLacquer);
  leftSide.position.z = -0.82;
  leftSide.castShadow = true;
  const rightSide = new THREE.Mesh(sideGeo, mats.crimsonLacquer);
  rightSide.position.z = 0.68;
  rightSide.castShadow = true;
  sleigh.add(leftSide, rightSide);

  // Inner floor & front dashboard & high backrest
  const floor = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.14, 1.42), mats.darkWood);
  floor.position.set(-0.08, 0.62, 0);
  sleigh.add(floor);

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.12, 1.48), mats.crimsonLacquer);
  backrest.position.set(-1.55, 1.22, 0);
  backrest.rotation.z = 0.24;
  sleigh.add(backrest);

  const frontProw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.92, 1.46), mats.crimsonLacquer);
  frontProw.position.set(1.68, 1.1, 0);
  frontProw.rotation.z = -0.45;
  sleigh.add(frontProw);

  // Ornate gold top trim rails
  [-0.75, 0.75].forEach((z) => {
    const trimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.55, 1.72, z),
      new THREE.Vector3(-0.98, 1.78, z),
      new THREE.Vector3(-0.32, 1.2, z),
      new THREE.Vector3(0.88, 1.18, z),
      new THREE.Vector3(1.88, 1.66, z),
    ]);
    const trim = new THREE.Mesh(new THREE.TubeGeometry(trimCurve, 28, 0.045, 8, false), mats.goldMetal);
    sleigh.add(trim);

    // Side swinging 3D brass sleigh bells (pivoted from top hanger loop so swing is visibly real)
    [-0.95, -0.35, 0.28, 0.9, 1.45].forEach((bx) => {
      const bellPivot = new THREE.Group();
      bellPivot.position.set(bx, 1.06, z + (z > 0 ? 0.16 : -0.16));
      const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.085, 0.14, 12), mats.goldMetal);
      bellBody.position.y = -0.09;
      const bellRim = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.018, 6, 12), mats.goldMetal);
      bellRim.rotation.x = Math.PI / 2;
      bellRim.position.y = -0.16;
      const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), mats.darkWood);
      clapper.position.y = -0.18;
      bellPivot.add(bellBody, bellRim, clapper);
      sleigh.add(bellPivot);
      swingingBells.push(bellPivot);
    });
  });

  // Plush bench seat
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 1.38), mats.velvetRed);
  seat.position.set(0.12, 0.9, 0);
  sleigh.add(seat);

  // Front antique brass bow lantern
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(2.08, 1.46, 0);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.16, 8), mats.goldMetal);
  lanternCap.position.y = 0.18;
  const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.24, 8), mats.lanternGlow);
  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 8), mats.goldMetal);
  lanternBase.position.y = -0.14;
  const lanternLight = new THREE.PointLight(0xffd275, 4.5, 9);
  lanternLight.position.set(0.1, 0, 0);
  const lanternHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffd670,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  lanternHalo.scale.set(0.95, 0.95, 1);
  lanternGroup.add(lanternCap, lanternGlass, lanternBase, lanternLight, lanternHalo);
  sleigh.add(lanternGroup);

  // Overflowing red toy sack + colorful wrapped gifts
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.64, 16, 14), mats.sackFabric);
  sack.scale.set(0.92, 1.15, 1.05);
  sack.position.set(-1.05, 1.38, -0.05);
  sleigh.add(sack);

  const giftSpecs = [
    { pos: [-0.82, 1.62, 0.38], size: [0.46, 0.42, 0.44], rot: [0.1, 0.4, -0.12], c: 0 },
    { pos: [-1.18, 1.88, -0.32], size: [0.42, 0.36, 0.4], rot: [-0.2, -0.3, 0.18], c: 1 },
    { pos: [-0.66, 1.56, -0.34], size: [0.36, 0.36, 0.36], rot: [0.12, 0.2, 0.08], c: 2 },
    { pos: [-1.32, 1.58, 0.22], size: [0.4, 0.48, 0.42], rot: [-0.15, 0.5, 0.22], c: 3 },
  ];
  giftSpecs.forEach((g) => {
    const gift = new THREE.Group();
    gift.position.set(g.pos[0], g.pos[1], g.pos[2]);
    gift.rotation.set(g.rot[0], g.rot[1], g.rot[2]);
    const box = new THREE.Mesh(new THREE.BoxGeometry(g.size[0], g.size[1], g.size[2]), mats.giftColors[g.c]);
    const ribA = new THREE.Mesh(
      new THREE.BoxGeometry(g.size[0] + 0.02, g.size[1] + 0.02, 0.06),
      mats.goldMetal
    );
    const ribB = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, g.size[1] + 0.02, g.size[2] + 0.02),
      mats.goldMetal
    );
    gift.add(box, ribA, ribB);
    sleigh.add(gift);
  });

  // Anchor points where leather reins attach to the sleigh prow + runner stardust emitters
  const reinLeftAnchor = new THREE.Object3D();
  reinLeftAnchor.position.set(1.9, 1.48, -0.45);
  const reinRightAnchor = new THREE.Object3D();
  reinRightAnchor.position.set(1.9, 1.48, 0.45);
  const trailLeftAnchor = new THREE.Object3D();
  trailLeftAnchor.position.set(-2.25, 0.2, -0.78);
  const trailRightAnchor = new THREE.Object3D();
  trailRightAnchor.position.set(-2.25, 0.2, 0.78);
  sleigh.add(reinLeftAnchor, reinRightAnchor, trailLeftAnchor, trailRightAnchor);

  return { sleigh, swingingBells, lanternGroup, reinLeftAnchor, reinRightAnchor, trailLeftAnchor, trailRightAnchor };
}

function buildSanta(mats: ReturnType<typeof buildSleighMaterials>) {
  const santa = new THREE.Group();
  santa.position.set(0.14, 1.08, 0);

  // Plump velvet torso coat + white fur bottom trim + center trim + black belt & gold buckle
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.56, 20, 18), mats.velvetRed);
  torso.scale.set(0.95, 1.15, 1.0);
  torso.position.y = 0.56;
  santa.add(torso);

  const furHem = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.095, 10, 22), mats.plushFur);
  furHem.rotation.x = Math.PI / 2;
  furHem.position.y = 0.08;
  santa.add(furHem);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.525, 0.075, 10, 24), mats.leatherDark);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.48;
  santa.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.24), mats.goldMetal);
  buckle.position.set(0.54, 0.48, 0);
  santa.add(buckle);

  const centerFurStrip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.92, 0.16), mats.plushFur);
  centerFurStrip.position.set(0.5, 0.54, 0);
  santa.add(centerFurStrip);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 10, 20), mats.plushFur);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.12;
  santa.add(collar);

  // Articulated Head Group
  const headPivot = new THREE.Group();
  headPivot.position.set(0.04, 1.18, 0);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 16), mats.skin);
  head.position.y = 0.22;
  headPivot.add(head);

  // Rosy cheeks, eyes, nose, eyebrows
  [-0.14, 0.14].forEach((z) => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), mats.cheek);
    cheek.position.set(0.24, 0.17, z);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), mats.eye);
    eye.position.set(0.275, 0.26, z * 0.72);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.042, 0.11), mats.plushFur);
    brow.position.set(0.28, 0.33, z * 0.72);
    brow.rotation.x = z > 0 ? -0.18 : 0.18;
    headPivot.add(cheek, eye, brow);
  });

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), mats.cheek);
  nose.position.set(0.31, 0.21, 0);
  headPivot.add(nose);

  // Sculpted flowing multi-lock white beard & mustache (billows backward!)
  const beardPivot = new THREE.Group();
  beardPivot.position.set(0.22, 0.14, 0);
  const mainBeard = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.56, 14), mats.plushFur);
  mainBeard.rotation.z = -Math.PI + 0.32;
  mainBeard.position.set(0.06, -0.22, 0);
  beardPivot.add(mainBeard);

  [-0.12, 0.12].forEach((z) => {
    const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), mats.plushFur);
    sideLock.scale.set(0.9, 1.35, 0.9);
    sideLock.position.set(0.02, -0.14, z);
    const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.13, 6, 8), mats.plushFur);
    stache.rotation.set(z > 0 ? 0.45 : -0.45, 0, Math.PI / 2 - 0.18);
    stache.position.set(0.12, 0.015, z * 0.75);
    beardPivot.add(sideLock, stache);
  });
  headPivot.add(beardPivot);

  // Curved floppy velvet Santa hat + fluffy fur brim + bouncing pom-pom
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.088, 10, 22), mats.plushFur);
  hatBrim.rotation.x = Math.PI / 2;
  hatBrim.position.set(-0.02, 0.42, 0);
  headPivot.add(hatBrim);

  const hatCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.02, 0.42, 0),
    new THREE.Vector3(-0.14, 0.72, 0.02),
    new THREE.Vector3(-0.42, 0.86, 0.06),
    new THREE.Vector3(-0.68, 0.7, 0.08),
  ]);
  const hatBody = new THREE.Mesh(new THREE.TubeGeometry(hatCurve, 18, 0.18, 12, false), mats.velvetRed);
  hatBody.scale.set(1, 0.95, 1.0);
  headPivot.add(hatBody);

  const pomPom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), mats.plushFur);
  pomPom.position.set(-0.7, 0.68, 0.08);
  headPivot.add(pomPom);

  santa.add(headPivot);

  // Left arm (holding reins steady)
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(0.14, 0.98, -0.48);
  const lSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.44, 8, 12), mats.velvetRed);
  lSleeve.rotation.z = -Math.PI / 2 + 0.25;
  lSleeve.position.set(0.28, -0.06, 0);
  const lCuff = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.05, 8, 14), mats.plushFur);
  lCuff.rotation.y = Math.PI / 2;
  lCuff.position.set(0.52, -0.1, 0);
  const lGlove = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), mats.leatherDark);
  lGlove.position.set(0.62, -0.1, 0);
  leftArmPivot.add(lSleeve, lCuff, lGlove);
  santa.add(leftArmPivot);

  // Right arm (raised high, JOYFULLY WAVING!)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.1, 1.02, 0.48);
  const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.36, 8, 12), mats.velvetRed);
  rUpper.rotation.x = 0.55;
  rUpper.position.set(0.06, 0.22, 0.14);
  const forearmPivot = new THREE.Group();
  forearmPivot.position.set(0.1, 0.38, 0.28);
  const rFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.32, 8, 12), mats.velvetRed);
  rFore.position.set(0.02, 0.18, 0.02);
  const rCuff = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.048, 8, 14), mats.plushFur);
  rCuff.rotation.x = Math.PI / 2;
  rCuff.position.set(0.02, 0.36, 0.02);
  const rGlove = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 12), mats.leatherDark);
  rGlove.scale.set(0.9, 1.15, 0.68);
  rGlove.position.set(0.02, 0.48, 0.02);
  forearmPivot.add(rFore, rCuff, rGlove);
  rightArmPivot.add(rUpper, forearmPivot);
  santa.add(rightArmPivot);

  return { santa, headPivot, beardPivot, pomPom, rightArmPivot, forearmPivot, leftArmPivot };
}

function buildReindeer(
  mats: ReturnType<typeof buildSleighMaterials>,
  glowTex: THREE.CanvasTexture,
  isRudolf: boolean,
  baseOffset: THREE.Vector3,
  phase: number
): ReindeerRig {
  const group = new THREE.Group();
  group.position.copy(baseOffset);

  // Muscular torso & chest ruff
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.88, 10, 16), mats.deerFur);
  body.rotation.z = Math.PI / 2;
  body.scale.set(1.0, 1.0, 0.92);
  body.position.y = 1.02;
  group.add(body);

  const chestRuff = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), mats.deerBelly);
  chestRuff.scale.set(1.05, 1.08, 0.85);
  chestRuff.position.set(0.46, 1.08, 0);
  group.add(chestRuff);

  // Red & gold leather harness collar with sparkling golden bells
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.055, 8, 18), mats.velvetRed);
  collar.rotation.y = Math.PI / 2;
  collar.rotation.x = 0.25;
  collar.position.set(0.42, 1.15, 0);
  group.add(collar);

  [-0.25, 0.0, 0.25].forEach((z) => {
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), mats.goldMetal);
    bell.position.set(0.56, 0.96 + Math.abs(z) * 0.25, z);
    group.add(bell);
  });

  const collarAnchor = new THREE.Object3D();
  collarAnchor.position.set(0.45, 1.24, 0);
  group.add(collarAnchor);

  // Short fluffy white tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 8), mats.deerBelly);
  tail.rotation.z = 1.15;
  tail.position.set(-0.72, 1.14, 0);
  group.add(tail);

  // Articulated Neck + Head + Snout + Ears + Antlers
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0.46, 1.16, 0);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.22, 0.62, 12), mats.deerFur);
  neck.position.set(0.18, 0.26, 0);
  neck.rotation.z = -0.58;
  neckPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), mats.deerFur);
  head.scale.set(1.25, 0.95, 0.9);
  head.position.set(0.42, 0.52, 0);
  neckPivot.add(head);

  const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.22, 8, 10), mats.deerBelly);
  snout.rotation.z = Math.PI / 2;
  snout.position.set(0.66, 0.46, 0);
  neckPivot.add(snout);

  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(isRudolf ? 0.095 : 0.068, 14, 14),
    isRudolf ? mats.noseRudolf : mats.noseDark
  );
  nose.position.set(0.81, 0.48, 0);
  neckPivot.add(nose);

  if (isRudolf) {
    const rudolfGlow = new THREE.PointLight(0xff2233, 5.2, 6.5);
    rudolfGlow.position.set(0.92, 0.5, 0);
    const rudolfHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff2b3c,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    rudolfHalo.position.set(0.84, 0.49, 0);
    rudolfHalo.scale.set(0.78, 0.78, 1);
    neckPivot.add(rudolfGlow, rudolfHalo);
  }

  // Ears & Eyes
  [-0.14, 0.14].forEach((z) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), mats.eye);
    eye.position.set(0.54, 0.57, z * 0.85);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 8), mats.deerFur);
    ear.position.set(0.32, 0.68, z * 1.15);
    ear.rotation.set(z > 0 ? 0.55 : -0.55, 0, 0.45);
    neckPivot.add(eye, ear);
  });

  // Realistic multi-branched Antlers
  [-0.1, 0.1].forEach((z) => {
    const mainBranch = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.38, 0.66, z),
      new THREE.Vector3(0.28, 0.94, z * 2.1),
      new THREE.Vector3(0.18, 1.24, z * 3.1),
      new THREE.Vector3(0.26, 1.44, z * 3.5),
    ]);
    neckPivot.add(new THREE.Mesh(new THREE.TubeGeometry(mainBranch, 12, 0.025, 6, false), mats.antler));

    const tine1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.3, 0.9, z * 1.9),
      new THREE.Vector3(0.45, 1.12, z * 2.3),
    ]);
    const tine2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.22, 1.12, z * 2.7),
      new THREE.Vector3(0.38, 1.32, z * 2.9),
    ]);
    neckPivot.add(
      new THREE.Mesh(new THREE.TubeGeometry(tine1, 6, 0.018, 5, false), mats.antler),
      new THREE.Mesh(new THREE.TubeGeometry(tine2, 6, 0.018, 5, false), mats.antler)
    );
  });

  group.add(neckPivot);

  // Articulated 2-segment legs (hip -> upper leg -> knee -> shin -> hoof)
  const makeLeg = (x: number, z: number) => {
    const hip = new THREE.Group();
    hip.position.set(x, 0.88, z);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.064, 0.44, 10), mats.deerFur);
    upper.position.y = -0.22;
    hip.add(upper);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.042, 0.44, 10), mats.deerFur);
    shin.position.y = -0.22;
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.1, 10), mats.hoof);
    hoof.position.y = -0.46;
    knee.add(shin, hoof);
    hip.add(knee);

    group.add(hip);
    return { hip, knee };
  };

  const legs = {
    fl: makeLeg(0.42, -0.19),
    fr: makeLeg(0.42, 0.19),
    bl: makeLeg(-0.46, -0.2),
    br: makeLeg(-0.46, 0.2),
  };

  return { group, neckPivot, legs, tail, baseOffset: baseOffset.clone(), phase, collarAnchor };
}

// Reusable scratch vectors to avoid GC pressure inside render loop
const _anchorA = new THREE.Vector3();
const _anchorB = new THREE.Vector3();
const _midPt = new THREE.Vector3();
const _trailL = new THREE.Vector3();
const _trailR = new THREE.Vector3();
const _ribbonPt = new THREE.Vector3();

export const FlyingSanta3DOverlay: React.FC<FlyingSanta3DOverlayProps> = ({
  active,
  flightKey,
  withSound = false,
  onComplete,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!active) return;
    if (withSound) {
      playSleighJingleBells();
    }

    const container = mountRef.current;
    if (!container) return;

    const width = window.innerWidth;
    const height = Math.max(240, Math.round(window.innerHeight * 0.56));

    // Detect software WebGL strictly for rendering cost tuning (same 3D geometry on all devices)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param) || '');
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Studio environment reflections so gold runners, buckles & bells gleam authentically
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 160);
    camera.position.set(0, 1.8, 22);
    camera.lookAt(0, 0.6, 0);

    // Warm/cool 3-point lighting rig
    const hemi = new THREE.HemisphereLight(0xbae6fd, 0x1e293b, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1cc, 2.25);
    keyLight.position.set(10, 14, 16);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 1.25);
    rimLight.position.set(-14, 6, -12);
    scene.add(rimLight);

    const sparkleTex = createSparkleTexture();
    const mats = buildSleighMaterials();
    mats.reinsMat.side = THREE.DoubleSide;
    const {
      sleigh,
      swingingBells,
      lanternGroup,
      reinLeftAnchor,
      reinRightAnchor,
      trailLeftAnchor,
      trailRightAnchor,
    } = buildSleigh(mats, sparkleTex);
    const santaRig = buildSanta(mats);
    sleigh.add(santaRig.santa);

    // Master assembly group that flies across the transparent 3D viewport
    const flightRig = new THREE.Group();
    flightRig.add(sleigh);

    // 4 Articulated Reindeer in dynamic 2x2 flying team formation
    const reindeerTeam: ReindeerRig[] = [
      buildReindeer(mats, sparkleTex, false, new THREE.Vector3(4.3, 0.05, -0.78), 0.0),
      buildReindeer(mats, sparkleTex, false, new THREE.Vector3(4.3, 0.08, 0.78), 0.55),
      buildReindeer(mats, sparkleTex, true, new THREE.Vector3(7.15, 0.24, -0.72), 1.15), // Lead Rudolf!
      buildReindeer(mats, sparkleTex, false, new THREE.Vector3(7.15, 0.2, 0.72), 1.72),
    ];
    reindeerTeam.forEach((r) => flightRig.add(r.group));

    // Visible 3D curved golden-leather rein ribbons (triangle strip, zero per-frame allocations)
    const REIN_SEGS = 10;
    const REIN_HALF_WIDTH = 0.032;
    const reinMeshes: { mesh: THREE.Mesh; a: THREE.Object3D; b: THREE.Object3D }[] = [];
    const makeRein = (a: THREE.Object3D, b: THREE.Object3D) => {
      const vertCount = (REIN_SEGS + 1) * 2;
      const positions = new Float32Array(vertCount * 3);
      const indices: number[] = [];
      for (let i = 0; i < REIN_SEGS; i++) {
        const i0 = i * 2;
        indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setIndex(indices);
      const mesh = new THREE.Mesh(geo, mats.reinsMat);
      mesh.frustumCulled = false;
      flightRig.add(mesh);
      reinMeshes.push({ mesh, a, b });
    };
    makeRein(reinLeftAnchor, reindeerTeam[0].collarAnchor);
    makeRein(reinRightAnchor, reindeerTeam[1].collarAnchor);
    makeRein(reindeerTeam[0].collarAnchor, reindeerTeam[2].collarAnchor);
    makeRein(reindeerTeam[1].collarAnchor, reindeerTeam[3].collarAnchor);

    // Slightly angle rig toward viewer for crisp 3D side-three-quarter depth silhouette
    flightRig.rotation.y = 0.18;
    flightRig.scale.setScalar(0.86);
    scene.add(flightRig);

    // Live 3D Golden Stardust Particle Stream
    const DUST_COUNT = 190;
    const dustPositions = new Float32Array(DUST_COUNT * 3);
    const dustStates: DustParticle[] = [];
    for (let i = 0; i < DUST_COUNT; i++) {
      dustPositions[i * 3] = -999;
      dustPositions[i * 3 + 1] = -999;
      dustPositions[i * 3 + 2] = -999;
      dustStates.push({ life: Math.random() * 1.6, maxLife: 1.0 + Math.random() * 1.2, vx: 0, vy: 0, vz: 0 });
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.44,
      map: sparkleTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    dustPoints.frustumCulled = false;
    scene.add(dustPoints);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      const nw = window.innerWidth;
      const nh = Math.max(240, Math.round(window.innerHeight * 0.56));
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', handleResize);

    // Compute visible horizontal world span so Santa enters cleanly from left & exits cleanly right
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const visibleH = 2 * Math.tan(vFov / 2) * camera.position.z;
    const getSpanX = () => (visibleH * (window.innerWidth / Math.max(240, window.innerHeight * 0.56))) * 0.5 + 11.5;

    let frameId = 0;
    let disposed = false;
    const startMs = performance.now();
    let lastMs = startMs;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl && typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min(0.08, Math.max(0.008, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const t = (nowMs - startMs) / 1000;
      const progress = Math.min(1, t / FLIGHT_DURATION_SEC);

      if (progress >= 1) {
        onCompleteRef.current();
        return;
      }

      const span = getSpanX();
      const xPos = THREE.MathUtils.lerp(-span - 2.5, span + 1.5, progress);
      const waveY = Math.sin(t * 1.45) * 1.15 + Math.cos(progress * Math.PI * 2) * 0.55;
      flightRig.position.set(xPos, waveY + 0.35, Math.sin(t * 0.8) * 1.2);
      flightRig.rotation.z = Math.sin(t * 1.45 + 0.5) * 0.065;
      flightRig.rotation.x = Math.sin(t * 1.9) * 0.035;

      // Sleigh bells & lantern sway (pivoted at hanger loops so swing is visibly real)
      lanternGroup.rotation.z = Math.sin(t * 5.2) * 0.14;
      swingingBells.forEach((b, idx) => {
        b.rotation.z = Math.sin(t * 9.2 + idx * 0.9) * 0.34;
        b.rotation.x = Math.cos(t * 7.4 + idx * 1.1) * 0.14;
      });

      // Santa joyful real-time motion: waving arm, bouncing head/hat, billowing beard
      santaRig.headPivot.rotation.z = Math.sin(t * 2.8) * 0.08;
      santaRig.headPivot.rotation.y = 0.28 + Math.sin(t * 1.6) * 0.16;
      santaRig.beardPivot.rotation.z = -0.14 + Math.sin(t * 6.5) * 0.06;
      santaRig.pomPom.position.y = 0.68 + Math.sin(t * 7.2) * 0.045;
      santaRig.rightArmPivot.rotation.z = Math.sin(t * 6.8) * 0.32;
      santaRig.forearmPivot.rotation.z = -0.18 + Math.sin(t * 9.5) * 0.42;
      santaRig.leftArmPivot.rotation.z = Math.sin(t * 4.2) * 0.04;

      // 4 Reindeer bounding mid-air gallop animation
      reindeerTeam.forEach((r) => {
        const g = t * 7.6 + r.phase;
        r.group.position.y = r.baseOffset.y + Math.sin(g) * 0.24;
        r.group.rotation.z = Math.cos(g) * 0.11;
        r.neckPivot.rotation.z = Math.sin(g - 0.5) * 0.14;
        r.tail.rotation.z = 1.15 + Math.sin(g * 1.2) * 0.25;

        // Front legs reach forward together, hind legs kick back in natural flying gallop
        const frontSwing = Math.sin(g) * 0.68;
        const backSwing = -Math.sin(g + 0.55) * 0.66;
        r.legs.fl.hip.rotation.z = frontSwing;
        r.legs.fl.knee.rotation.z = -Math.max(0, frontSwing) * 0.72;
        r.legs.fr.hip.rotation.z = frontSwing * 0.92 + 0.14;
        r.legs.fr.knee.rotation.z = -Math.max(0, frontSwing) * 0.62;

        r.legs.bl.hip.rotation.z = backSwing;
        r.legs.bl.knee.rotation.z = Math.max(0, -backSwing) * 0.58;
        r.legs.br.hip.rotation.z = backSwing * 0.9 - 0.12;
        r.legs.br.knee.rotation.z = Math.max(0, -backSwing) * 0.5;
      });

      flightRig.updateMatrixWorld(true);

      // Update dynamic 3D curved golden-leather rein ribbons between sleigh & moving collars
      const sag = 0.2 + Math.sin(t * 7.6) * 0.06;
      reinMeshes.forEach(({ mesh, a, b }) => {
        flightRig.worldToLocal(a.getWorldPosition(_anchorA));
        flightRig.worldToLocal(b.getWorldPosition(_anchorB));
        _midPt.lerpVectors(_anchorA, _anchorB, 0.5);
        _midPt.y -= sag;
        const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i <= REIN_SEGS; i++) {
          const u = i / REIN_SEGS;
          const inv = 1 - u;
          // Quadratic Bezier curve through (_anchorA, _midPt, _anchorB)
          _ribbonPt.set(
            inv * inv * _anchorA.x + 2 * inv * u * _midPt.x + u * u * _anchorB.x,
            inv * inv * _anchorA.y + 2 * inv * u * _midPt.y + u * u * _anchorB.y,
            inv * inv * _anchorA.z + 2 * inv * u * _midPt.z + u * u * _anchorB.z
          );
          posAttr.setXYZ(i * 2, _ribbonPt.x, _ribbonPt.y - REIN_HALF_WIDTH, _ribbonPt.z);
          posAttr.setXYZ(i * 2 + 1, _ribbonPt.x, _ribbonPt.y + REIN_HALF_WIDTH, _ribbonPt.z);
        }
        posAttr.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
      });

      // Emit and animate golden stardust trail right off the real runner tail world positions
      trailLeftAnchor.getWorldPosition(_trailL);
      trailRightAnchor.getWorldPosition(_trailR);
      const dAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < DUST_COUNT; i++) {
        const st = dustStates[i];
        st.life += dt;
        if (st.life >= st.maxLife) {
          st.life = 0;
          const src = i % 2 === 0 ? _trailL : _trailR;
          dAttr.setXYZ(
            i,
            src.x + (Math.random() - 0.5) * 0.45,
            src.y + (Math.random() - 0.5) * 0.35,
            src.z + (Math.random() - 0.5) * 0.35
          );
          st.vx = -2.4 - Math.random() * 2.6;
          st.vy = -0.25 + (Math.random() - 0.5) * 0.85;
          st.vz = (Math.random() - 0.5) * 0.45;
        } else {
          dAttr.setXYZ(i, dAttr.getX(i) + st.vx * dt, dAttr.getY(i) + st.vy * dt, dAttr.getZ(i) + st.vz * dt);
        }
      }
      dAttr.needsUpdate = true;

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      sparkleTex.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [active, flightKey, withSound]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-x-0 top-0 h-[56vh] pointer-events-none z-[48] overflow-hidden"
    >
      <div ref={mountRef} className="w-full h-full" />
      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 text-xs sm:text-sm font-extrabold tracking-wide text-amber-300 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
        Yangi yil muborak! ✨❄️
      </div>
    </div>
  );
};
