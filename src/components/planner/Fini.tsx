"use client";
// Fini: Finasset's 3D robot guide, built from simple shapes with three.js (no downloaded models).
// It reacts to the client's progress: waves, nods, cheers, looks worried, celebrates.
// It only ever delivers the planner's own friendly lines; it never suggests investments.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type FiniAction = "idle" | "wave" | "nod" | "thumbs" | "worried" | "relieved" | "celebrate" | "point";
export interface FiniProps {
  action: { type: FiniAction; n: number };
  /** 1 (anxious) to 5 (relaxed): mirrors the feelings slider. Null when not in use. */
  mood?: number | null;
  className?: string;
}

const DUR: Record<FiniAction, number> = { idle: 0, wave: 2.4, nod: 1.1, thumbs: 1.5, worried: 3.2, relieved: 1.6, celebrate: 2.8, point: 1.8 };
const BLUE = 0x2477b8, GREEN = 0x8bb443, ORANGE = 0xf67c20;

interface Pose { lz: number; lx: number; lf: number; rz: number; rx: number; rf: number; pitch: number; yaw: number; roll: number; jump: number; spin: number; smile: number; eye: number; happy: number; glow: number }
const BASE: Pose = { lz: 0.18, lx: 0, lf: 0.2, rz: -0.18, rx: 0, rf: 0.2, pitch: 0, yaw: 0, roll: 0, jump: 0, spin: 0, smile: 0.35, eye: 1, happy: 0, glow: 0.6 };

/** The pose an action asks for at time t (seconds since it started), blended in and out. */
function actionPose(type: FiniAction, t: number): Partial<Pose> {
  const d = DUR[type], k = d ? Math.min(1, t / d) : 0;
  const env = Math.min(1, t / 0.25, (d - t) / 0.35); // ease in over 0.25s, out over 0.35s
  const w = Math.max(0, env);
  const mix = (v: number, base: number) => base + (v - base) * w;
  switch (type) {
    case "wave":
      return { lz: mix(2.55, BASE.lz), lf: mix(0.9 + Math.sin(t * 11) * 0.55, BASE.lf), roll: mix(0.12, 0), smile: mix(0.9, BASE.smile), happy: w, glow: mix(1, BASE.glow) };
    case "nod":
      return { pitch: Math.sin(k * Math.PI * 3) * 0.22 * w, smile: mix(0.6, BASE.smile) };
    case "thumbs":
      return { lz: mix(1.25, BASE.lz), lx: mix(-0.7, 0), lf: mix(1.6, BASE.lf), jump: Math.sin(k * Math.PI) * 0.28, smile: mix(1, BASE.smile), happy: w, glow: mix(1, BASE.glow) };
    case "worried":
      return { lz: mix(0.05, BASE.lz), rz: mix(-0.05, BASE.rz), lx: mix(-0.9, 0), rx: mix(-0.9, 0), lf: mix(1.7, BASE.lf), rf: mix(1.7, BASE.rf), roll: mix(-0.14, 0), yaw: Math.sin(t * 18) * 0.04 * w, smile: mix(-0.75, BASE.smile), eye: mix(0.55, 1), glow: mix(0.25, BASE.glow) };
    case "relieved":
      return { pitch: mix(-0.12, 0), jump: Math.sin(k * Math.PI) * 0.12, smile: mix(0.7, BASE.smile), happy: w * 0.8 };
    case "celebrate": {
      const hop = Math.abs(Math.sin(k * Math.PI * 2)) * 0.45;
      return { lz: mix(2.7, BASE.lz), rz: mix(-2.7, BASE.rz), lf: mix(0.3 + Math.sin(t * 14) * 0.3, BASE.lf), rf: mix(0.3 - Math.sin(t * 14) * 0.3, BASE.rf), jump: hop * w, spin: k < 0.7 ? (k / 0.7) * Math.PI * 2 : Math.PI * 2, smile: mix(1, BASE.smile), happy: w, glow: mix(1, BASE.glow) };
    }
    case "point":
      return { lz: mix(1.45, BASE.lz), lx: mix(-0.25, 0), lf: mix(0.1, BASE.lf), yaw: mix(0.45, 0), smile: mix(0.6, BASE.smile) };
    default:
      return {};
  }
}

export default function Fini({ action, mood = null, className }: FiniProps) {
  const mount = useRef<HTMLDivElement>(null);
  const ctl = useRef<{ play: (a: FiniAction) => void; setMood: (m: number | null) => void } | null>(null);

  useEffect(() => {
    const el = mount.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      el.classList.add("fini-off"); // no WebGL: the speech bubble still works
      return;
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    camera.position.set(0, 1.35, 7.2);
    camera.lookAt(0, 1.2, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9bb5, 1.25));
    const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(3, 5, 4); scene.add(key);
    const rim = new THREE.DirectionalLight(0x7cc0ff, 1.1); rim.position.set(-4, 3, -3); scene.add(rim);

    const std = (color: number, rough = 0.38, metal = 0.12) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    const shell = std(0xf3f6fb, 0.32, 0.08), blue = std(BLUE, 0.4, 0.3), dark = std(0x0e1a2b, 0.18, 0.55);
    const glowMat = (c: number) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9, roughness: 0.4 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x9fe6ff });
    const geos: THREE.BufferGeometry[] = [];
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { geos.push(g); return new THREE.Mesh(g, m); };

    const robot = new THREE.Group(); scene.add(robot);
    const body = new THREE.Group(); robot.add(body);

    // Torso, waist ring, rounded base
    const torso = mesh(new THREE.CapsuleGeometry(0.56, 0.5, 10, 28), shell); torso.scale.set(1, 1, 0.86); torso.position.y = 1.0; body.add(torso);
    const waist = mesh(new THREE.TorusGeometry(0.5, 0.06, 12, 40), blue); waist.rotation.x = Math.PI / 2; waist.position.y = 0.72; body.add(waist);
    // Chest panel with the Finasset logo bars
    const panel = mesh(new RoundedBoxGeometry(0.56, 0.36, 0.08, 4, 0.05), dark); panel.position.set(0, 1.12, 0.47); body.add(panel);
    [[BLUE, 0.1], [GREEN, 0.16], [ORANGE, 0.24]].forEach(([c, h], i) => {
      const bar = mesh(new RoundedBoxGeometry(0.07, h, 0.04, 2, 0.02), glowMat(c)); bar.position.set(-0.11 + i * 0.11, 1.02 + h / 2, 0.52); body.add(bar);
    });
    // Hover glow under the robot, and its shadow
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x7cc0ff, transparent: true, opacity: 0.55 });
    const ring = mesh(new THREE.RingGeometry(0.28, 0.42, 40), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.12; robot.add(ring);
    const shadow = mesh(new THREE.CircleGeometry(0.6, 32), new THREE.MeshBasicMaterial({ color: 0x0a1626, transparent: true, opacity: 0.18 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.01; scene.add(shadow);

    // Head: rounded shell, dark visor, glowing eyes and mouth, ears, antenna
    const neck = mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.18, 16), blue); neck.position.y = 1.62; body.add(neck);
    const head = new THREE.Group(); head.position.y = 1.72; body.add(head);
    const skull = mesh(new RoundedBoxGeometry(1.12, 0.86, 0.9, 6, 0.26), shell); skull.position.y = 0.4; head.add(skull);
    const visor = mesh(new RoundedBoxGeometry(0.9, 0.56, 0.1, 4, 0.13), dark); visor.position.set(0, 0.42, 0.42); head.add(visor);
    const eyes: THREE.Mesh[] = [], happyEyes: THREE.Mesh[] = [];
    [-0.2, 0.2].forEach((x) => {
      const e = mesh(new THREE.CapsuleGeometry(0.06, 0.09, 4, 12), eyeMat); e.position.set(x, 0.47, 0.48); head.add(e); eyes.push(e);
      const h = mesh(new THREE.TorusGeometry(0.075, 0.024, 8, 20, Math.PI), eyeMat); h.position.set(x, 0.44, 0.48); h.visible = false; head.add(h); happyEyes.push(h);
    });
    const mouth = mesh(new THREE.TorusGeometry(0.12, 0.022, 8, 24, Math.PI), eyeMat); mouth.position.set(0, 0.29, 0.48); head.add(mouth);
    [-1, 1].forEach((s) => { const ear = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 20), blue); ear.rotation.z = Math.PI / 2; ear.position.set(s * 0.6, 0.4, 0); head.add(ear); });
    const stalk = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.26, 8), dark); stalk.position.y = 0.95; head.add(stalk);
    const bulbMat = glowMat(ORANGE);
    const bulb = mesh(new THREE.SphereGeometry(0.09, 20, 16), bulbMat); bulb.position.y = 1.1; head.add(bulb);

    // Arms: shoulder pivot, upper arm, elbow pivot, forearm, hand
    const arm = (side: 1 | -1) => {
      const shoulder = new THREE.Group(); shoulder.position.set(side * 0.66, 1.28, 0); body.add(shoulder);
      const joint = mesh(new THREE.SphereGeometry(0.13, 16, 12), blue); shoulder.add(joint);
      const upper = mesh(new THREE.CapsuleGeometry(0.1, 0.28, 6, 14), shell); upper.position.y = -0.25; shoulder.add(upper);
      const elbow = new THREE.Group(); elbow.position.y = -0.46; shoulder.add(elbow);
      const fore = mesh(new THREE.CapsuleGeometry(0.09, 0.24, 6, 14), shell); fore.position.y = -0.18; elbow.add(fore);
      const hand = mesh(new THREE.SphereGeometry(0.13, 16, 12), blue); hand.position.y = -0.4; elbow.add(hand);
      return { shoulder, elbow };
    };
    const L = arm(1), R = arm(-1); // L is on the viewer's right

    // State
    let current: FiniAction = "idle", started = 0, moodVal: number | null = null;
    const pose: Pose = { ...BASE };
    let blinkAt = 2, blinkUntil = 0, raf = 0, visible = true, last = performance.now();
    const pointer = { x: 0, y: 0 };
    const clock = new THREE.Clock();

    const size = () => {
      const w = el.clientWidth || 120, h = el.clientHeight || 140;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    size();
    const ro = new ResizeObserver(() => { size(); if (reduced) frame(); }); ro.observe(el);
    const onMove = (e: PointerEvent) => { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1; };
    addEventListener("pointermove", onMove, { passive: true });

    function frame() {
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
      const t = clock.getElapsedTime(), at = t - started;
      if (current !== "idle" && at > DUR[current]) current = "idle";
      const target: Pose = { ...BASE, ...actionPose(current, at) };
      if (moodVal != null && current === "idle") { target.smile = (moodVal - 3) / 2.2; target.eye = 0.6 + (moodVal - 1) * 0.1; target.happy = moodVal >= 5 ? 1 : 0; }
      if (!reduced && current === "idle") { target.yaw += pointer.x * 0.35; target.pitch += pointer.y * 0.12; }
      // Smoothly approach the target pose
      const f = reduced ? 1 : 1 - Math.pow(0.0008, dt);
      (Object.keys(pose) as (keyof Pose)[]).forEach((k) => {
        if (k === "spin" || k === "jump") pose[k] = target[k]; else pose[k] += (target[k] - pose[k]) * f;
      });
      const bob = reduced ? 0 : Math.sin(t * 2.1) * 0.05;
      body.position.y = bob + pose.jump;
      robot.rotation.y = pose.spin % (Math.PI * 2) + (reduced ? 0 : Math.sin(t * 0.7) * 0.05);
      head.rotation.set(pose.pitch, pose.yaw, pose.roll);
      L.shoulder.rotation.set(pose.lx, 0, pose.lz); L.elbow.rotation.z = pose.lf;
      R.shoulder.rotation.set(pose.rx, 0, pose.rz); R.elbow.rotation.z = -pose.rf;
      // Face
      let blink = 1;
      if (!reduced) { if (t > blinkAt) { blinkUntil = t + 0.13; blinkAt = t + 2.5 + Math.random() * 2.5; } if (t < blinkUntil) blink = 0.12; }
      const showHappy = pose.happy > 0.5;
      eyes.forEach((e) => { e.visible = !showHappy; e.scale.set(pose.eye, pose.eye * blink, 1); });
      happyEyes.forEach((h) => { h.visible = showHappy; });
      const s = Math.max(-1, Math.min(1, pose.smile));
      mouth.scale.set(0.8 + Math.abs(s) * 0.25, -s || 0.05, 1);
      mouth.position.y = 0.29 + (s < 0 ? -0.05 : 0);
      bulbMat.emissiveIntensity = 0.4 + pose.glow * 0.9 + (reduced ? 0 : Math.sin(t * 4) * 0.15);
      ringMat.opacity = 0.35 + (reduced ? 0.15 : Math.sin(t * 2.1) * 0.15);
      shadow.scale.setScalar(1 - (bob + pose.jump) * 0.6);
      renderer.render(scene, camera);
    }
    const loop = () => { if (visible && !document.hidden) frame(); raf = requestAnimationFrame(loop); };
    if (reduced) frame(); else raf = requestAnimationFrame(loop);

    // Only animate while the robot is on screen
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(el);

    ctl.current = {
      play: (a) => { current = a; started = clock.getElapsedTime(); if (reduced) { Object.assign(pose, BASE, actionPose(a, Math.min(0.6, DUR[a] / 2))); frame(); } },
      setMood: (m) => { moodVal = m; if (reduced) frame(); },
    };

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener("pointermove", onMove);
      geos.forEach((g) => g.dispose());
      scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose()); });
      renderer.dispose(); renderer.domElement.remove(); ctl.current = null;
    };
  }, []);

  useEffect(() => { ctl.current?.play(action.type); }, [action.n, action.type]);
  useEffect(() => { ctl.current?.setMood(mood); }, [mood]);

  return <div ref={mount} className={"fini " + (className ?? "")} role="img" aria-label="Fini, the Finasset robot guide" />;
}
