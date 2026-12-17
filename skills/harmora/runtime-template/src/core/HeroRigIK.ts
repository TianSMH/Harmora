import * as THREE from "three";
import { addFineInk, pbrMat, placeBoneSegment, setShadows, solveTwoBoneIK } from "./LookDev3D";

export type HeroMood = "neutral" | "focused" | "happy" | "amazed" | "cheer";

export interface HeroIKPose {
  pos: [number, number, number];
  rotY: number;
  mood: HeroMood;
  lookX?: number;
  lookY?: number;
  headPitch?: number;
  headYaw?: number;
  torsoLeanX?: number;
  torsoTwistY?: number;
  /** World-space IK target for Right Hand (e.g. crank, lever, switch, or tool). */
  rightHandWorldTarget?: THREE.Vector3 | null;
  /** World-space IK target for Left Hand (e.g. crank, lever, switch, or tool). */
  leftHandWorldTarget?: THREE.Vector3 | null;
  raiseBothArms?: boolean;
  frame: number;
}

export interface HeroRigIK {
  root: THREE.Group;
  applyPose: (pose: HeroIKPose) => void;
}

export interface HeroRigStyle {
  skinHex?: number;
  shirtHex?: number;
  pantsHex?: number;
  shoeHex?: number;
  hairHex?: number;
}

/**
 * Reusable stylized PBR articulated 3D character rig with 2-Bone Analytical IK arms,
 * curved eye-tracking face canvas (with specular catchlights & blinking), and refined fine ink outlines.
 */
export function createHeroRigIK(style: HeroRigStyle = {}): HeroRigIK {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinColor = style.skinHex ?? 0xc38461;
  const shirtColor = style.shirtHex ?? 0xeab832;
  const skinMat = pbrMat(skinColor, { roughness: 0.72 });
  const noseMat = pbrMat(new THREE.Color(skinColor).multiplyScalar(0.92).getHex(), { roughness: 0.72 });
  const shirtMat = pbrMat(shirtColor, { roughness: 0.78 });
  const collarMat = pbrMat(new THREE.Color(shirtColor).multiplyScalar(0.92).getHex(), { roughness: 0.78 });
  const placketMat = pbrMat(new THREE.Color(shirtColor).multiplyScalar(0.86).getHex(), { roughness: 0.8 });
  const buttonMat = pbrMat(0x5c3c1c, { roughness: 0.55 });
  const pantsMat = pbrMat(style.pantsHex ?? 0x2751b8, { roughness: 0.82 });
  const shoeMat = pbrMat(style.shoeHex ?? 0xd83a2d, { roughness: 0.62 });
  const soleMat = pbrMat(0xf4f6fa, { roughness: 0.75 });
  const hairMat = pbrMat(style.hairHex ?? 0x211e26, { roughness: 0.84 });

  const makeLeg = (xSign: number) => {
    const leg = new THREE.Group();
    leg.position.set(xSign * 0.16, 0.78, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 8, 16), pantsMat);
    thigh.position.y = -0.18;
    addFineInk(thigh, { hull: true, hullScale: 1.025 });

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.3, 8, 16), pantsMat);
    shin.position.set(0, -0.5, 0.01);
    addFineInk(shin, { hull: true, hullScale: 1.025 });

    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.14, 8, 14), shoeMat);
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(1.05, 1.0, 0.82);
    shoe.position.set(0, -0.7, 0.08);
    addFineInk(shoe, { hull: true, hullScale: 1.028 });

    const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.15, 6, 12), soleMat);
    sole.rotation.x = Math.PI / 2;
    sole.scale.set(1.06, 1.02, 0.34);
    sole.position.set(0, -0.75, 0.08);

    leg.add(thigh, shin, shoe, sole);
    return leg;
  };

  bodyGroup.add(makeLeg(-1), makeLeg(1));

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.78, 0);
  bodyGroup.add(torsoPivot);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.18, 18), pantsMat);
  pelvis.position.y = 0.06;
  addFineInk(pelvis, { hull: true, hullScale: 1.022 });
  torsoPivot.add(pelvis);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.62, 22), shirtMat);
  torso.position.y = 0.43;
  torso.scale.set(1.08, 1, 0.84);
  addFineInk(torso, { hull: true, hullScale: 1.022 });
  torsoPivot.add(torso);

  const shouldersCap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 14), shirtMat);
  shouldersCap.scale.set(1.12, 0.56, 0.84);
  shouldersCap.position.y = 0.71;
  addFineInk(shouldersCap, { hull: true, hullScale: 1.022 });
  torsoPivot.add(shouldersCap);

  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.54, 0.04), placketMat);
  placket.position.set(0, 0.44, 0.22);
  torsoPivot.add(placket);
  for (const by of [0.6, 0.47, 0.34, 0.22]) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), buttonMat);
    btn.position.set(0, by, 0.245);
    torsoPivot.add(btn);
  }
  for (const cx of [-0.11, 0.11]) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.1), collarMat);
    flap.position.set(cx, 0.75, 0.15);
    flap.rotation.z = cx < 0 ? -0.32 : 0.32;
    flap.rotation.y = cx < 0 ? 0.22 : -0.22;
    addFineInk(flap, { creases: true, opacity: 0.45 });
    torsoPivot.add(flap);

    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.03), collarMat);
    pocket.position.set(cx * 1.25, 0.51, 0.215);
    addFineInk(pocket, { creases: true, opacity: 0.4 });
    torsoPivot.add(pocket);
  }

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.08, 0.01);
  torsoPivot.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.18, 16), skinMat);
  neck.position.y = -0.26;
  headGroup.add(neck);

  const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.32, 30, 24), skinMat);
  headSphere.scale.set(0.96, 1.04, 0.94);
  addFineInk(headSphere, { hull: true, hullScale: 1.022 });
  headGroup.add(headSphere);

  for (const ex of [-0.31, 0.31]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 12), skinMat);
    ear.scale.set(0.65, 1.05, 0.8);
    ear.position.set(ex, -0.02, -0.02);
    addFineInk(ear, { hull: true, hullScale: 1.03 });
    headGroup.add(ear);
  }

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 12), noseMat);
  nose.scale.set(1.0, 0.9, 1.2);
  nose.position.set(0, -0.03, 0.315);
  headGroup.add(nose);

  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = 512;
  faceCanvas.height = 512;
  const faceCtx = faceCanvas.getContext("2d")!;
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;

  const faceGeo = new THREE.SphereGeometry(
    0.326,
    24,
    18,
    -Math.PI * 0.3,
    Math.PI * 0.6,
    Math.PI * 0.24,
    Math.PI * 0.54
  );
  const faceMesh = new THREE.Mesh(
    faceGeo,
    new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, depthWrite: false })
  );
  faceMesh.scale.set(0.96, 1.04, 0.94);
  faceMesh.rotation.y = Math.PI * 0.5;
  headGroup.add(faceMesh);

  let lastFaceKey = "";
  const updateFace = (mood: HeroMood, lookX: number, lookY: number, blink: boolean) => {
    const lx = Math.round(lookX * 10);
    const ly = Math.round(lookY * 10);
    const key = `${mood}|${lx}|${ly}|${blink ? 1 : 0}`;
    if (key === lastFaceKey) return;
    lastFaceKey = key;

    const ctx = faceCtx;
    ctx.clearRect(0, 0, 512, 512);

    ctx.fillStyle = "rgba(218, 98, 96, 0.32)";
    for (const cx of [136, 376]) {
      ctx.beginPath();
      ctx.ellipse(cx, 315, 36, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const drawEye = (cx: number, isLeft: boolean) => {
      const cy = 225;
      if (blink) {
        ctx.strokeStyle = "#1d1a21";
        ctx.lineWidth = 12;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx - 34, cy + 4);
        ctx.quadraticCurveTo(cx, cy + 16, cx + 34, cy + 4);
        ctx.stroke();
      } else {
        const ry = mood === "amazed" ? 48 : 42;
        ctx.fillStyle = "#fcfdff";
        ctx.strokeStyle = "#1d1a21";
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 38, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const px = cx + lookX * 13;
        const py = cy - lookY * 12;
        ctx.fillStyle = "#1e1b26";
        ctx.beginPath();
        ctx.arc(px, py, mood === "amazed" ? 20 : 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(px - 6, py - 7, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px + 5, py + 5, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = "#1d1a21";
      ctx.lineWidth = 11;
      ctx.lineCap = "round";
      ctx.beginPath();
      const browY = mood === "amazed" || mood === "cheer" ? cy - 64 : cy - 54;
      const tilt = mood === "focused" ? (isLeft ? 8 : -8) : 0;
      ctx.moveTo(cx - 28, browY - tilt);
      ctx.quadraticCurveTo(cx, browY - 12, cx + 28, browY + tilt);
      ctx.stroke();
    };

    drawEye(172, true);
    drawEye(340, false);

    ctx.strokeStyle = "#1d1a21";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    if (mood === "cheer" || mood === "amazed") {
      ctx.fillStyle = "#7a1f2b";
      ctx.beginPath();
      ctx.arc(256, 355, 42, 0, Math.PI, false);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ec6a7e";
      ctx.beginPath();
      ctx.ellipse(256, 384, 21, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (mood === "happy") {
      ctx.beginPath();
      ctx.arc(256, 342, 42, Math.PI * 0.15, Math.PI * 0.85, false);
      ctx.stroke();
    } else if (mood === "focused") {
      ctx.beginPath();
      ctx.arc(256, 354, 28, Math.PI * 0.18, Math.PI * 0.78, false);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(228, 362);
      ctx.quadraticCurveTo(256, 372, 284, 362);
      ctx.stroke();
    }

    faceTex.needsUpdate = true;
  };

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.335, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.44),
    hairMat
  );
  hairCap.position.set(0, 0.085, -0.045);
  hairCap.scale.set(0.98, 1.0, 0.98);
  headGroup.add(hairCap);

  const spikes: Array<[number, number, number, number, number, number, number]> = [
    [0, 0.44, 0.02, 0.05, 0, 0.0, 0.25],
    [-0.17, 0.41, 0.04, 0.1, 0, 0.44, 0.22],
    [0.17, 0.41, 0.04, 0.1, 0, -0.44, 0.22],
    [-0.29, 0.29, 0.0, 0.05, 0, 0.86, 0.19],
    [0.29, 0.29, 0.0, 0.05, 0, -0.86, 0.19],
    [-0.12, 0.37, -0.18, -0.35, 0, 0.34, 0.21],
    [0.12, 0.37, -0.18, -0.35, 0, -0.34, 0.21],
    [0, 0.34, -0.25, -0.58, 0, 0, 0.22],
  ];
  for (const [x, y, z, rx, ry, rz, h] of spikes) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.095, h, 8), hairMat);
    sp.position.set(x, y, z);
    sp.rotation.set(rx, ry, rz);
    headGroup.add(sp);
  }

  const UPPER_LEN = 0.41;
  const LOWER_LEN = 0.39;

  const shoulderAnchorL = new THREE.Object3D();
  shoulderAnchorL.position.set(-0.31, 0.65, 0.02);
  torsoPivot.add(shoulderAnchorL);

  const shoulderAnchorR = new THREE.Object3D();
  shoulderAnchorR.position.set(0.31, 0.65, 0.02);
  torsoPivot.add(shoulderAnchorR);

  const buildIKArmVisuals = (isRight: boolean) => {
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, UPPER_LEN - 0.1, 8, 14), shirtMat);
    addFineInk(upper, { hull: true, hullScale: 1.028 });

    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.074, 12, 10), shirtMat);

    const lower = new THREE.Group();
    const sleeveMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, LOWER_LEN - 0.12, 8, 14), shirtMat);
    addFineInk(sleeveMesh, { hull: true, hullScale: 1.028 });
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.06, 14), collarMat);
    cuff.position.y = LOWER_LEN * 0.42;
    lower.add(sleeveMesh, cuff);

    const hand = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), skinMat);
    palm.scale.set(1.0, 1.05, 0.85);
    addFineInk(palm, { hull: true, hullScale: 1.035 });
    const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.065, 6, 10), skinMat);
    fingers.rotation.z = Math.PI / 2;
    fingers.position.set(0, 0.03, 0.04);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.04, 6, 8), skinMat);
    thumb.position.set(isRight ? -0.055 : 0.055, 0.02, 0.02);
    thumb.rotation.z = isRight ? 0.6 : -0.6;
    hand.add(palm, fingers, thumb);

    root.add(upper, elbowBall, lower, hand);
    return { upper, elbowBall, lower, hand };
  };

  const armL = buildIKArmVisuals(false);
  const armR = buildIKArmVisuals(true);

  setShadows(root, true, true);

  const applyPose = (pose: HeroIKPose) => {
    root.position.set(...pose.pos);
    root.rotation.y = pose.rotY;

    const breathe = Math.sin(pose.frame * 0.1) * 0.015;
    bodyGroup.position.y = breathe;
    torsoPivot.rotation.x = pose.torsoLeanX ?? 0;
    torsoPivot.rotation.y = pose.torsoTwistY ?? 0;

    headGroup.rotation.x = pose.headPitch ?? 0;
    headGroup.rotation.y = pose.headYaw ?? 0;

    const blinkCycle = pose.frame % 102;
    const isBlink = blinkCycle >= 98 && blinkCycle <= 100;
    updateFace(pose.mood, pose.lookX ?? 0, pose.lookY ?? 0, isBlink);

    root.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();

    const getLocalShoulder = (anchor: THREE.Object3D) => {
      const w = new THREE.Vector3();
      anchor.getWorldPosition(w);
      return w.applyMatrix4(invRoot);
    };

    const sR = getLocalShoulder(shoulderAnchorR);
    const sL = getLocalShoulder(shoulderAnchorL);

    let targetR: THREE.Vector3;
    let poleR: THREE.Vector3;
    if (pose.rightHandWorldTarget) {
      targetR = pose.rightHandWorldTarget.clone().applyMatrix4(invRoot);
      poleR = new THREE.Vector3(sR.x + 0.45, sR.y - 0.18, sR.z - 0.25);
    } else if (pose.raiseBothArms) {
      const wave = Math.sin(pose.frame * 0.3) * 0.08;
      targetR = new THREE.Vector3(sR.x + 0.18, sR.y + 0.56 + wave, sR.z + 0.08);
      poleR = new THREE.Vector3(sR.x + 0.5, sR.y, sR.z - 0.3);
    } else {
      targetR = new THREE.Vector3(sR.x + 0.08, sR.y - 0.52, sR.z + 0.08);
      poleR = new THREE.Vector3(sR.x + 0.35, sR.y - 0.2, sR.z - 0.35);
    }

    const ikR = solveTwoBoneIK(sR, targetR, poleR, UPPER_LEN, LOWER_LEN);
    placeBoneSegment(armR.upper, ikR.shoulder, ikR.elbow);
    armR.elbowBall.position.copy(ikR.elbow);
    placeBoneSegment(armR.lower, ikR.elbow, ikR.hand);
    armR.hand.position.copy(ikR.hand);
    armR.hand.lookAt(ikR.hand.clone().add(new THREE.Vector3().subVectors(ikR.hand, ikR.elbow)));

    let targetL: THREE.Vector3;
    let poleL: THREE.Vector3;
    if (pose.leftHandWorldTarget) {
      targetL = pose.leftHandWorldTarget.clone().applyMatrix4(invRoot);
      poleL = new THREE.Vector3(sL.x - 0.45, sL.y - 0.18, sL.z - 0.25);
    } else if (pose.raiseBothArms) {
      const wave = Math.cos(pose.frame * 0.3) * 0.08;
      targetL = new THREE.Vector3(sL.x - 0.18, sL.y + 0.56 + wave, sL.z + 0.08);
      poleL = new THREE.Vector3(sL.x - 0.5, sL.y, sL.z - 0.3);
    } else {
      targetL = new THREE.Vector3(sL.x - 0.02, sL.y - 0.44, sL.z + 0.12);
      poleL = new THREE.Vector3(sL.x - 0.45, sL.y - 0.2, sL.z - 0.12);
    }

    const ikL = solveTwoBoneIK(sL, targetL, poleL, UPPER_LEN, LOWER_LEN);
    placeBoneSegment(armL.upper, ikL.shoulder, ikL.elbow);
    armL.elbowBall.position.copy(ikL.elbow);
    placeBoneSegment(armL.lower, ikL.elbow, ikL.hand);
    armL.hand.position.copy(ikL.hand);
    armL.hand.lookAt(ikL.hand.clone().add(new THREE.Vector3().subVectors(ikL.hand, ikL.elbow)));
  };

  return { root, applyPose };
}
