"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { ORGAN_KEYS, ORGAN_META, type OrganKey } from "@/lib/atlas";

type AnatomyLayer = "surface" | "xray" | "organs";
type CameraPreset = "front" | "back" | "left" | "right";

interface Anatomy3DProps {
  activeOrgan: OrganKey | null;
  availableOrgans?: OrganKey[] | null;
  className?: string;
  onSelectOrgan: (key: OrganKey | null) => void;
  onResetFilters: () => void;
}

export default function Anatomy3D({
  activeOrgan,
  availableOrgans,
  className,
  onSelectOrgan,
  onResetFilters,
}: Anatomy3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const calloutsRef = useRef<HTMLDivElement | null>(null);
  const angleReadoutRef = useRef<HTMLDivElement | null>(null);

  const activeOrganRef = useRef<OrganKey | null>(activeOrgan);
  const availableRef = useRef<Set<OrganKey> | null>(null);
  const onSelectRef = useRef(onSelectOrgan);
  const [layer, setLayer] = useState<AnatomyLayer>("surface");
  const [autoRotate, setAutoRotate] = useState(false);

  useEffect(() => {
    activeOrganRef.current = activeOrgan;
  }, [activeOrgan]);
  useEffect(() => {
    availableRef.current =
      availableOrgans && availableOrgans.length > 0
        ? new Set(availableOrgans)
        : null;
    engine.current?.refresh?.();
  }, [availableOrgans]);
  useEffect(() => {
    onSelectRef.current = onSelectOrgan;
  }, [onSelectOrgan]);

  const engine = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    skinGroup: THREE.Group;
    skeletonGroup: THREE.Group;
    organsGroup: THREE.Group;
    organMeshes: Partial<Record<OrganKey, THREE.Mesh[]>>;
    organAnchors: Partial<Record<OrganKey, THREE.Vector3>>;
    calloutEls: Partial<Record<OrganKey, HTMLButtonElement>>;
    heartGroup: THREE.Group | null;
    lungsGroup: THREE.Group | null;
    raycaster: THREE.Raycaster;
    pointer: THREE.Vector2;
    state: {
      yaw: number;
      pitch: number;
      dist: number;
      lookY: number;
      targetYaw: number;
      targetPitch: number;
      targetDist: number;
      targetLookY: number;
      dragging: boolean;
      dragMoved: boolean;
      prevX: number;
      prevY: number;
      autoRotate: boolean;
      hovered: OrganKey | null;
    };
    refresh?: () => void;
    cleanup: () => void;
  } | null>(null);

  const applyLayer = useCallback((next: AnatomyLayer) => {
    const eng = engine.current;
    if (!eng) return;
    const { skinGroup, skeletonGroup } = eng;
    if (next === "organs") {
      skinGroup.visible = false;
      skeletonGroup.visible = false;
      return;
    }
    skinGroup.visible = true;
    skeletonGroup.visible = true;
    const opacity = next === "xray" ? 0.1 : 0.3;
    skinGroup.children.forEach((child) => {
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.MeshPhysicalMaterial | undefined;
      if (mat) mat.opacity = opacity;
    });
  }, []);

  const setPreset = useCallback((preset: CameraPreset) => {
    const eng = engine.current;
    if (!eng) return;
    eng.state.autoRotate = false;
    setAutoRotate(false);
    if (preset === "front") {
      eng.state.targetYaw = 0;
    } else if (preset === "back") {
      eng.state.targetYaw = Math.PI;
    } else if (preset === "left") {
      eng.state.targetYaw = Math.PI / 2;
    } else {
      eng.state.targetYaw = -Math.PI / 2;
    }
    eng.state.targetPitch = 0.05;
  }, []);

  const resetCamera = useCallback(() => {
    const eng = engine.current;
    if (!eng) return;
    eng.state.targetYaw = 0.15;
    eng.state.targetPitch = 0.06;
    eng.state.targetDist = 5.0;
    eng.state.targetLookY = 0.25;
    onResetFilters();
  }, [onResetFilters]);

  // Focus camera when organ selection changes.
  useEffect(() => {
    const eng = engine.current;
    if (!eng) return;
    if (activeOrgan && ORGAN_META[activeOrgan]) {
      const meta = ORGAN_META[activeOrgan];
      eng.state.targetYaw = meta.camYaw;
      eng.state.targetPitch = meta.camPitch;
      eng.state.targetDist = meta.camDist;
      eng.state.targetLookY = meta.targetY;
      eng.state.autoRotate = false;
      setAutoRotate(false);
    } else {
      eng.state.targetDist = 5.0;
      eng.state.targetLookY = 0.25;
    }
  }, [activeOrgan]);

  useEffect(() => {
    applyLayer(layer);
  }, [layer, applyLayer]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 480;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, window.innerWidth < 640 ? 1.5 : 2),
    );
    renderer.domElement.style.touchAction = "pan-y";
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.insertBefore(renderer.domElement, container.firstChild);

    // Studio clinical 3-point lighting.
    scene.add(new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.95));
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x99f6e4, 0.65);
    rimLight.position.set(-4, 4, -5);
    scene.add(rimLight);
    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.45);
    fillLight.position.set(0, -3, 4);
    scene.add(fillLight);

    const bodyGroup = new THREE.Group();
    scene.add(bodyGroup);
    const skinGroup = new THREE.Group();
    const skeletonGroup = new THREE.Group();
    const organsGroup = new THREE.Group();
    bodyGroup.add(skinGroup, skeletonGroup, organsGroup);

    const organMeshes: Partial<Record<OrganKey, THREE.Mesh[]>> = {};
    const organAnchors: Partial<Record<OrganKey, THREE.Vector3>> = {};

    function registerOrganMesh(key: OrganKey, mesh: THREE.Mesh): THREE.Mesh {
      mesh.userData.organKey = key;
      const list = organMeshes[key] ?? [];
      list.push(mesh);
      organMeshes[key] = list;
      return mesh;
    }

    // ---- Turntable base ----
    const baseGroup = new THREE.Group();
    baseGroup.position.y = -1.68;
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.18, 0.04, 64),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.1 }),
    );
    baseGroup.add(disc);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 0.98, 64),
      new THREE.MeshBasicMaterial({
        color: 0x0f766e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    baseGroup.add(ring);
    const tickMat = new THREE.MeshBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.55,
    });
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const isMajor = i % 6 === 0;
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(isMajor ? 0.025 : 0.012, 0.005, isMajor ? 0.12 : 0.06),
        tickMat,
      );
      const r = 1.04;
      tick.position.set(Math.sin(ang) * r, 0.025, Math.cos(ang) * r);
      tick.rotation.y = ang;
      baseGroup.add(tick);
    }
    bodyGroup.add(baseGroup);

    // ---- Body shell ----
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbd5e1,
      roughness: 0.28,
      metalness: 0.04,
      transparent: true,
      opacity: 0.3,
      clearcoat: 0.15,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const torsoPts = [
      new THREE.Vector2(0.01, -0.1),
      new THREE.Vector2(0.28, -0.02),
      new THREE.Vector2(0.36, 0.12),
      new THREE.Vector2(0.3, 0.36),
      new THREE.Vector2(0.35, 0.68),
      new THREE.Vector2(0.41, 1.02),
      new THREE.Vector2(0.43, 1.2),
      new THREE.Vector2(0.18, 1.28),
      new THREE.Vector2(0.12, 1.42),
      new THREE.Vector2(0.01, 1.44),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 40);
    torsoGeo.scale(1.0, 1.0, 0.62);
    skinGroup.add(new THREE.Mesh(torsoGeo, skinMat));

    const headGeo = new THREE.SphereGeometry(0.23, 32, 28);
    headGeo.scale(0.84, 1.08, 0.94);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.set(0, 1.62, 0.01);
    skinGroup.add(head);

    function addLimb(points: THREE.Vector3[], radiusTop: number, radiusBot: number, segs = 24) {
      const curve = new THREE.CatmullRomCurve3(points);
      const geo = new THREE.TubeGeometry(curve, segs, radiusTop, 18, false);
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        const t = Math.floor(i / 19) / segs;
        const pt = curve.getPointAt(Math.min(1, Math.max(0, t)));
        v.fromBufferAttribute(pos, i).sub(pt);
        const scale = 1 - t * (1 - radiusBot / radiusTop);
        v.multiplyScalar(scale).add(pt);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      geo.computeVertexNormals();
      skinGroup.add(new THREE.Mesh(geo, skinMat));
    }

    [-1, 1].forEach((side) => {
      const delt = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 16), skinMat);
      delt.position.set(side * 0.44, 1.15, 0);
      skinGroup.add(delt);
      addLimb(
        [
          new THREE.Vector3(side * 0.45, 1.14, 0),
          new THREE.Vector3(side * 0.54, 0.68, -0.02),
          new THREE.Vector3(side * 0.58, 0.24, 0.04),
          new THREE.Vector3(side * 0.6, 0.02, 0.06),
        ],
        0.115,
        0.062,
      );
      addLimb(
        [
          new THREE.Vector3(side * 0.2, 0.02, 0),
          new THREE.Vector3(side * 0.21, -0.68, 0.02),
          new THREE.Vector3(side * 0.2, -1.24, -0.03),
          new THREE.Vector3(side * 0.2, -1.6, 0),
        ],
        0.165,
        0.075,
        28,
      );
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), skinMat);
      foot.scale.set(0.85, 0.5, 1.65);
      foot.position.set(side * 0.2, -1.62, 0.06);
      skinGroup.add(foot);
    });

    // ---- Skeleton ----
    const boneMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.45,
      metalness: 0.05,
      transparent: true,
      opacity: 0.48,
    });
    for (let i = 0; i < 18; i++) {
      const y = 0.08 + i * 0.075;
      const z = -0.1 + Math.sin(i * 0.35) * 0.025;
      const vert = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.048, 12), boneMat);
      vert.position.set(0, y, z);
      skeletonGroup.add(vert);
    }
    const sternum = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.38, 0.025), boneMat);
    sternum.position.set(0, 0.96, 0.17);
    skeletonGroup.add(sternum);
    for (let r = 0; r < 7; r++) {
      const y = 0.68 + r * 0.078;
      const w = 0.26 + Math.sin((r / 6) * Math.PI) * 0.07;
      [-1, 1].forEach((side) => {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, y + 0.02, -0.09),
          new THREE.Vector3(side * w * 0.85, y, -0.04),
          new THREE.Vector3(side * w, y - 0.02, 0.06),
          new THREE.Vector3(side * 0.04, y - 0.03, 0.16),
        ]);
        skeletonGroup.add(
          new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.014, 8, false), boneMat),
        );
      });
    }
    [-1, 1].forEach((side) => {
      const clav = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.04, 1.18, 0.14),
        new THREE.Vector3(side * 0.22, 1.21, 0.1),
        new THREE.Vector3(side * 0.4, 1.19, 0.02),
      ]);
      skeletonGroup.add(
        new THREE.Mesh(new THREE.TubeGeometry(clav, 12, 0.016, 8, false), boneMat),
      );
    });
    const pelvis = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.038, 12, 28), boneMat);
    pelvis.rotation.x = Math.PI / 2.2;
    pelvis.scale.set(1.15, 0.72, 1);
    pelvis.position.set(0, 0.06, 0);
    skeletonGroup.add(pelvis);
    [-1, 1].forEach((side) => {
      const femur = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.032, 0.78, 12),
        boneMat,
      );
      femur.position.set(side * 0.2, -0.34, 0);
      skeletonGroup.add(femur);
    });

    // ---- Organs ----
    const brainMat = new THREE.MeshPhysicalMaterial({
      color: 0xf472b6,
      roughness: 0.42,
      metalness: 0.02,
      clearcoat: 0.25,
    });
    [-1, 1].forEach((side) => {
      const hemi = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 20), brainMat.clone());
      hemi.scale.set(0.75, 0.92, 1.18);
      hemi.position.set(side * 0.062, 1.66, 0);
      organsGroup.add(registerOrganMesh("brain", hemi));
    });
    const cerebellum = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 14), brainMat.clone());
    cerebellum.scale.set(1.25, 0.65, 0.85);
    cerebellum.position.set(0, 1.54, -0.06);
    organsGroup.add(registerOrganMesh("brain", cerebellum));
    organAnchors.brain = new THREE.Vector3(0, 1.66, 0.14);

    // Heart + lungs live in groups so they can animate. Groups are attached to
    // organsGroup, but world positions are used for the camera anchors.
    const heartGroup = new THREE.Group();
    heartGroup.position.set(0.055, 0.92, 0.06);
    const heartMat = new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      roughness: 0.32,
      metalness: 0.05,
      clearcoat: 0.45,
    });
    const myocardium = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 20), heartMat);
    myocardium.scale.set(0.88, 1.18, 0.86);
    myocardium.rotation.z = 0.32;
    heartGroup.add(registerOrganMesh("heart", myocardium));
    const aortaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.01, 0.06, 0),
      new THREE.Vector3(-0.02, 0.16, 0.01),
      new THREE.Vector3(0.04, 0.18, -0.02),
      new THREE.Vector3(0.03, 0.04, -0.06),
    ]);
    heartGroup.add(
      registerOrganMesh(
        "heart",
        new THREE.Mesh(new THREE.TubeGeometry(aortaCurve, 18, 0.022, 10, false), heartMat.clone()),
      ),
    );
    organsGroup.add(heartGroup);
    organAnchors.heart = new THREE.Vector3(0.06, 0.94, 0.16);

    const lungsGroup = new THREE.Group();
    lungsGroup.position.set(0, 0.96, 0);
    const lungMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.45,
      transparent: true,
      opacity: 0.72,
      clearcoat: 0.2,
    });
    [-1, 1].forEach((side) => {
      const lung = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 20), lungMat.clone());
      lung.scale.set(0.82, 1.55, 0.78);
      lung.position.set(side * 0.165, 0, 0);
      lung.rotation.z = side * -0.1;
      lungsGroup.add(registerOrganMesh("lungs", lung));
    });
    const trachea = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.26, 12), lungMat.clone());
    trachea.position.set(0, 0.28, 0.01);
    lungsGroup.add(registerOrganMesh("lungs", trachea));
    organsGroup.add(lungsGroup);
    organAnchors.lungs = new THREE.Vector3(-0.2, 1.02, 0.12);

    const liverMat = new THREE.MeshPhysicalMaterial({ color: 0xb45309, roughness: 0.36, clearcoat: 0.35 });
    const liver = new THREE.Mesh(new THREE.SphereGeometry(0.135, 22, 18), liverMat);
    liver.scale.set(1.32, 0.68, 0.85);
    liver.position.set(-0.11, 0.58, 0.06);
    liver.rotation.z = 0.22;
    organsGroup.add(registerOrganMesh("liver_gi", liver));
    const stomachMat = new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, roughness: 0.42, clearcoat: 0.2 });
    const stomachCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, 0.64, 0.03),
      new THREE.Vector3(0.13, 0.56, 0.05),
      new THREE.Vector3(0.11, 0.44, 0.06),
      new THREE.Vector3(0.01, 0.42, 0.04),
    ]);
    organsGroup.add(
      registerOrganMesh(
        "liver_gi",
        new THREE.Mesh(new THREE.TubeGeometry(stomachCurve, 18, 0.052, 12, false), stomachMat),
      ),
    );
    const giCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.12, 0.35, 0.05),
      new THREE.Vector3(0.12, 0.32, 0.06),
      new THREE.Vector3(-0.1, 0.24, 0.06),
      new THREE.Vector3(0.1, 0.18, 0.05),
    ]);
    organsGroup.add(
      registerOrganMesh(
        "liver_gi",
        new THREE.Mesh(new THREE.TubeGeometry(giCurve, 26, 0.036, 10, false), stomachMat.clone()),
      ),
    );
    organAnchors.liver_gi = new THREE.Vector3(-0.12, 0.54, 0.16);

    const kidneyMat = new THREE.MeshPhysicalMaterial({ color: 0x7c3aed, roughness: 0.36, clearcoat: 0.35 });
    [-1, 1].forEach((side) => {
      const kidney = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 14), kidneyMat.clone());
      kidney.scale.set(0.75, 1.32, 0.68);
      kidney.position.set(side * 0.125, side === -1 ? 0.4 : 0.44, -0.09);
      kidney.rotation.z = side * 0.18;
      organsGroup.add(registerOrganMesh("kidneys", kidney));
    });
    organAnchors.kidneys = new THREE.Vector3(0.14, 0.44, -0.17);

    const mskMat = new THREE.MeshPhysicalMaterial({ color: 0x0f766e, roughness: 0.35, clearcoat: 0.3 });
    [-1, 1].forEach((side) => {
      const knee = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 12, 24), mskMat.clone());
      knee.rotation.x = Math.PI / 2;
      knee.position.set(side * 0.2, -0.74, 0.02);
      organsGroup.add(registerOrganMesh("msk", knee));
    });
    organAnchors.msk = new THREE.Vector3(0.22, -0.74, 0.12);

    const vascMat = new THREE.MeshPhysicalMaterial({
      color: 0xe11d48,
      roughness: 0.35,
      transparent: true,
      opacity: 0.45,
    });
    const descAorta = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.013, 0.72, 10), vascMat);
    descAorta.position.set(0.01, 0.52, -0.02);
    organsGroup.add(registerOrganMesh("blood", descAorta));
    [-1, 1].forEach((side) => {
      const iliac = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.008, 0.65, 8), vascMat.clone());
      iliac.position.set(side * 0.11, -0.12, 0);
      iliac.rotation.z = side * 0.24;
      organsGroup.add(registerOrganMesh("blood", iliac));
    });
    organAnchors.blood = new THREE.Vector3(0, 0.16, 0.14);

    // ---- Callout badges (DOM overlay) ----
    const calloutsLayer = calloutsRef.current;
    const calloutEls: Partial<Record<OrganKey, HTMLButtonElement>> = {};
    if (calloutsLayer) {
      calloutsLayer.innerHTML = "";
      ORGAN_KEYS.forEach((key) => {
        const meta = ORGAN_META[key];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className =
          "organ-callout glass-hud border border-[#E2E8F0] rounded-full px-2.5 py-1 shadow-sm hidden sm:flex items-center gap-1.5 text-[10px] font-semibold text-[#0F172A] hover:border-[#0F766E]";
        btn.innerHTML = `<span class="w-2 h-2 rounded-full shrink-0" style="background:${meta.color}"></span><span>${meta.label}</span>`;
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          onSelectRef.current(key);
        });
        calloutsLayer.appendChild(btn);
        calloutEls[key] = btn;
      });
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const state = {
      yaw: 0.15,
      pitch: 0.06,
      dist: 5.0,
      lookY: 0.25,
      targetYaw: 0.15,
      targetPitch: 0.06,
      targetDist: 5.0,
      targetLookY: 0.25,
      dragging: false,
      dragMoved: false,
      prevX: 0,
      prevY: 0,
      autoRotate: false,
      hovered: null as OrganKey | null,
    };

    function updateHighlights() {
      const active = activeOrganRef.current;
      const hovered = state.hovered;
      const avail = availableRef.current;
      (Object.keys(organMeshes) as OrganKey[]).forEach((key) => {
        const isSel = active === key;
        const isHov = hovered === key;
        const isAvailable = !avail || avail.has(key);
        const dimOthers = Boolean(active) && !isSel;
        (organMeshes[key] ?? []).forEach((mesh) => {
          const mat = mesh.material as THREE.MeshPhysicalMaterial | undefined;
          if (!mat) return;
          if (!isAvailable) {
            // No records for this organ under the active family member.
            mat.emissive = new THREE.Color(0x000000);
            mat.emissiveIntensity = 0;
            mat.opacity = 0.12;
            mat.transparent = true;
            return;
          }
          if (isSel) {
            mat.emissive = new THREE.Color(ORGAN_META[key].color);
            mat.emissiveIntensity = 0.55;
            mat.opacity = 1.0;
          } else if (isHov) {
            mat.emissive = new THREE.Color(0x0f766e);
            mat.emissiveIntensity = 0.35;
            mat.opacity = 0.95;
          } else {
            mat.emissive = new THREE.Color(0x000000);
            mat.emissiveIntensity = 0;
            mat.opacity = dimOthers ? 0.28 : key === "lungs" ? 0.72 : key === "blood" ? 0.45 : 0.95;
          }
          mat.transparent = mat.opacity < 0.99;
        });
      });
    }

    function getIntersectedOrgan(e: PointerEvent): OrganKey | null {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const all: THREE.Mesh[] = [];
      const avail = availableRef.current;
      (Object.keys(organMeshes) as OrganKey[]).forEach((key) => {
        if (avail && !avail.has(key)) return;
        all.push(...(organMeshes[key] ?? []));
      });
      const hits = raycaster.intersectObjects(all, false);
      const key = hits[0]?.object.userData.organKey as OrganKey | undefined;
      return key ?? null;
    }

    const dom = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      state.dragging = true;
      state.dragMoved = false;
      state.prevX = e.clientX;
      state.prevY = e.clientY;
      state.autoRotate = false;
      setAutoRotate(false);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (state.dragging) {
        const dx = e.clientX - state.prevX;
        const dy = e.clientY - state.prevY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) state.dragMoved = true;
        state.targetYaw -= dx * 0.0085;
        state.targetPitch = Math.max(-0.55, Math.min(0.65, state.targetPitch + dy * 0.0065));
        state.prevX = e.clientX;
        state.prevY = e.clientY;
      } else if (e.target === dom) {
        const key = getIntersectedOrgan(e);
        state.hovered = key;
        dom.style.cursor = key ? "pointer" : state.dragging ? "grabbing" : "grab";
        updateHighlights();
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (state.dragging && !state.dragMoved && e.target === dom) {
        const key = getIntersectedOrgan(e);
        if (key) onSelectRef.current(key);
      }
      state.dragging = false;
    };
    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    let rafId = 0;
    let disposed = false;
    const tempV = new THREE.Vector3();

    function updateCallouts() {
      const w = renderer.domElement.clientWidth;
      const h = renderer.domElement.clientHeight;
      const avail = availableRef.current;
      (Object.keys(organAnchors) as OrganKey[]).forEach((key) => {
        const el = calloutEls[key];
        const anchor = organAnchors[key];
        if (!el || !anchor) return;
        tempV.copy(anchor).project(camera);
        const x = (tempV.x * 0.5 + 0.5) * w;
        const y = (-tempV.y * 0.5 + 0.5) * h;
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;

        const toCam = camera.position.clone().sub(anchor).normalize();
        const outward = new THREE.Vector3(anchor.x, 0, anchor.z).normalize();
        const facing = outward.lengthSq() > 0.001 ? outward.dot(toCam) : 1;
        const isAvailable = !avail || avail.has(key);
        if (!isAvailable) {
          el.style.opacity = "0.18";
          el.style.pointerEvents = "none";
          el.style.borderColor = "#E2E8F0";
          el.style.backgroundColor = "rgba(255,255,255,0.6)";
          el.style.zIndex = "5";
          return;
        }
        el.style.pointerEvents = "auto";
        const isSelected = activeOrganRef.current === key;
        if (isSelected) {
          el.style.opacity = "1";
          el.style.zIndex = "24";
          el.style.borderColor = "#0F766E";
          el.style.backgroundColor = "#F0FDFA";
        } else {
          el.style.opacity = facing < -0.15 ? "0.28" : "0.92";
          el.style.zIndex = facing < -0.15 ? "8" : "15";
          el.style.borderColor = "#E2E8F0";
          el.style.backgroundColor = "rgba(255,255,255,0.85)";
        }
      });
    }

    function animate() {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const t = performance.now() * 0.001;
      if (state.autoRotate && !state.dragging) state.targetYaw += 0.0045;

      state.yaw += (state.targetYaw - state.yaw) * 0.08;
      state.pitch += (state.targetPitch - state.pitch) * 0.08;
      state.dist += (state.targetDist - state.dist) * 0.08;
      state.lookY += (state.targetLookY - state.lookY) * 0.08;

      camera.position.x = Math.sin(state.yaw) * Math.cos(state.pitch) * state.dist;
      camera.position.y = state.lookY + Math.sin(state.pitch) * state.dist;
      camera.position.z = Math.cos(state.yaw) * Math.cos(state.pitch) * state.dist;
      camera.lookAt(0, state.lookY, 0);

      // Lub-dub heartbeat
      const beatPhase = (t * 1.15) % 1.0;
      let pulse = 1.0;
      if (beatPhase < 0.12) pulse = 1.0 + Math.sin((beatPhase / 0.12) * Math.PI) * 0.09;
      else if (beatPhase > 0.22 && beatPhase < 0.34) {
        pulse = 1.0 + Math.sin(((beatPhase - 0.22) / 0.12) * Math.PI) * 0.055;
      }
      heartGroup.scale.setScalar(pulse);

      // Breathing
      const breath = 1.0 + Math.sin(t * 1.4) * 0.032;
      lungsGroup.scale.set(breath, 1.0 + (breath - 1.0) * 0.5, breath);

      let deg = Math.round(((state.yaw * 180) / Math.PI) % 360);
      if (deg < 0) deg += 360;
      const viewLabel =
        deg >= 315 || deg < 45
          ? "Anterior"
          : deg >= 45 && deg < 135
            ? "Left Lateral"
            : deg >= 135 && deg < 225
              ? "Posterior"
              : "Right Lateral";
      if (angleReadoutRef.current) {
        angleReadoutRef.current.textContent = `${deg}° ${viewLabel}`;
      }

      renderer.render(scene, camera);
      updateCallouts();
    }

    function onResize() {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener("resize", onResize);
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    updateHighlights();
    updateCallouts();
    animate();

    engine.current = {
      scene,
      camera,
      renderer,
      skinGroup,
      skeletonGroup,
      organsGroup,
      organMeshes,
      organAnchors,
      calloutEls,
      heartGroup,
      lungsGroup,
      raycaster,
      pointer,
      state,
      refresh: updateHighlights,
      cleanup: () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("resize", onResize);
        resizeObserver.disconnect();
        dom.removeEventListener("pointerdown", onPointerDown);
        renderer.dispose();
        if (dom.parentElement === container) container.removeChild(dom);
      },
    };

    return () => {
      engine.current?.cleanup();
      engine.current = null;
    };
    // Engine is created once on mount; selection changes are handled by refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-apply highlight colours whenever selection changes.
  useEffect(() => {
    const eng = engine.current;
    if (!eng) return;
    if (activeOrgan && ORGAN_META[activeOrgan]) {
      const meta = ORGAN_META[activeOrgan];
      eng.state.targetYaw = meta.camYaw;
      eng.state.targetPitch = meta.camPitch;
      eng.state.targetDist = meta.camDist;
      eng.state.targetLookY = meta.targetY;
    } else {
      eng.state.targetDist = 5.0;
      eng.state.targetLookY = 0.25;
    }
  }, [activeOrgan]);

  return (
    <>
      <div
        id="anatomy-viewport"
        ref={containerRef}
        className={`relative w-full flex-1 rounded-2xl border border-[#E2E8F0] overflow-hidden select-none ${
          className ?? "h-[340px] sm:h-[460px] lg:h-[520px]"
        }`}
      >
      <div
        id="organ-callouts-layer"
        ref={calloutsRef}
        className="absolute inset-0 pointer-events-none overflow-hidden z-10"
      />

      <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5 max-w-[65%]">
        <div className="glass-hud border border-[#E2E8F0] rounded-xl px-2.5 py-1.5 shadow-sm flex items-center gap-2">
          <span
            className="w-2 h-2 rounded-full"
            style={{
              backgroundColor: activeOrgan
                ? ORGAN_META[activeOrgan].color
                : "#0F766E",
            }}
          />
          <span className="text-xs font-semibold text-[#0F172A]">
            {activeOrgan ? ORGAN_META[activeOrgan].label : "All Systems"}
          </span>
          {activeOrgan && (
            <button
              type="button"
              onClick={() => {
                onSelectOrgan(null);
                resetCamera();
              }}
              className="text-[10px] font-semibold text-[#0F766E] hover:underline ml-1"
            >
              Show All
            </button>
          )}
        </div>
        <div
          ref={angleReadoutRef}
          className="glass-hud border border-[#E2E8F0] rounded-xl px-2.5 py-1.5 font-mono text-[10px] font-semibold text-[#475569] shadow-sm"
        >
          0° Anterior
        </div>
      </div>

      <div className="absolute top-3 right-3 z-20 glass-hud border border-[#E2E8F0] rounded-xl p-1 shadow-sm flex items-center gap-0.5">
        {(["surface", "xray", "organs"] as AnatomyLayer[]).map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => setLayer(l)}
            className={`px-2 py-1 rounded-lg text-[10px] transition ${
              layer === l
                ? "font-semibold bg-[#0F766E] text-white"
                : "font-medium text-[#475569] hover:text-[#0F172A]"
            }`}
          >
            {l === "surface" ? "Surface" : l === "xray" ? "X-Ray" : "Organs"}
          </button>
        ))}
      </div>

      <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-1.5">
        <div className="glass-hud border border-[#E2E8F0] rounded-xl p-1 shadow-sm flex items-center gap-0.5">
          {(["front", "back", "left", "right"] as CameraPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreset(p)}
              className="px-2 py-1 rounded-lg text-[10px] font-semibold text-[#475569] hover:bg-white hover:text-[#0F766E] transition capitalize"
            >
              {p}
            </button>
          ))}
        </div>
        <div className="glass-hud border border-[#E2E8F0] rounded-xl p-1 shadow-sm flex items-center gap-0.5">
          <button
            type="button"
            title="Toggle Auto-Rotate"
            onClick={() => {
              const next = !autoRotate;
              setAutoRotate(next);
              const eng = engine.current;
              if (eng) eng.state.autoRotate = next;
            }}
            className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition ${
              autoRotate
                ? "bg-[#0F766E] text-white"
                : "text-[#475569] hover:bg-white"
            }`}
          >
            ⟳ Auto
          </button>
          <button
            type="button"
            title="Reset View"
            onClick={() => {
              resetCamera();
            }}
            className="px-2 py-1 rounded-lg text-[10px] font-semibold text-[#475569] hover:bg-white transition"
          >
            Reset
          </button>
        </div>
      </div>

      <div className="hidden sm:flex absolute bottom-3 right-3 z-20 glass-hud border border-[#E2E8F0] rounded-xl px-2.5 py-1 text-[10px] text-[#64748B] items-center gap-1.5 pointer-events-none">
        <span>Drag 360° to rotate · Click any organ</span>
      </div>
      </div>

      <div className="flex sm:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pt-2.5 pb-1">
        <button
          type="button"
          onClick={() => onSelectOrgan?.(null)}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
            !activeOrgan
              ? "bg-[#0F766E] text-white border-[#0F766E]"
              : "bg-white text-slate-600 border-slate-200"
          }`}
        >
          All Body
        </button>
        {ORGAN_KEYS.map((organ) => {
          const isAvailable =
            !availableOrgans ||
            availableOrgans.length === 0 ||
            availableOrgans.includes(organ);
          const active = activeOrgan === organ;
          return (
            <button
              key={organ}
              type="button"
              disabled={!isAvailable}
              onClick={() => onSelectOrgan?.(active ? null : organ)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                active
                  ? "bg-[#0F766E] text-white border-[#0F766E]"
                  : isAvailable
                    ? "bg-white text-slate-700 border-slate-200"
                    : "bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed"
              }`}
            >
              {ORGAN_META[organ].label}
            </button>
          );
        })}
      </div>
    </>
  );
}
