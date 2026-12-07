// ============================================================
// SearchTree3D — Interactive 3D Backtracking Search-Tree & Tile Matrix
// ============================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type {
    DigitMapping,
    SearchNodeStatus,
    SearchTraceNode,
    SolverResult,
} from '@cryptarithmetic/shared';

interface SearchTree3DProps {
    expression: string;
    result: SolverResult | null;
    solving: boolean;
    theme: 'dark' | 'light';
}

interface HoverInfo {
    title: string;
    detail: string;
    status: string;
    x: number;
    y: number;
}

const STATUS_COLORS: Record<SearchNodeStatus, number> = {
    root: 0x6366f1,
    explored: 0x38bdf8,
    pruned: 0xf59e0b,
    backtracked: 0xef4444,
    solution: 0x10b981,
};

function extractLetters(expression: string): { letters: string[]; leading: Set<string> } {
    const cleaned = expression.toUpperCase().replace(/[^A-Z+\-*/= ]/g, ' ');
    const words = cleaned.split(/[+\-*/=\s]+/).filter(Boolean);
    const leading = new Set<string>(words.map((w) => w[0]).filter(Boolean));
    const letters = Array.from(new Set(words.join('').split(''))).slice(0, 10);
    return { letters, leading };
}

/**
 * Generates a fallback preview tree from letters when no solve trace exists yet,
 * so the 3D scene always illustrates the CSP branching structure on initial load.
 */
function buildPreviewTrace(letters: string[]): SearchTraceNode[] {
    const nodes: SearchTraceNode[] = [{ id: 0, parentId: null, depth: 0, status: 'root' }];
    if (letters.length === 0) return nodes;

    let nextId = 1;
    const maxDepth = Math.min(4, letters.length);
    let parentId = 0;

    for (let d = 1; d <= maxDepth; d++) {
        const letter = letters[d - 1];
        const solId = nextId++;
        nodes.push({
            id: solId,
            parentId,
            depth: d,
            letter,
            digit: undefined,
            status: 'explored',
        });

        // Add representative pruned / backtracked sibling branches for visual topology
        const prunedId = nextId++;
        nodes.push({
            id: prunedId,
            parentId,
            depth: d,
            letter,
            digit: (d * 3) % 10,
            status: d % 2 === 0 ? 'pruned' : 'backtracked',
        });

        if (d <= 2) {
            const extraId = nextId++;
            nodes.push({
                id: extraId,
                parentId,
                depth: d,
                letter,
                digit: (d * 7) % 10,
                status: 'pruned',
            });
        }

        parentId = solId;
    }

    return nodes;
}

interface PositionedNode {
    node: SearchTraceNode;
    position: THREE.Vector3;
}

/**
 * Lays out tree nodes in 3D space using BFS depth layers and golden-angle spiral spread.
 */
function layoutSearchTree(nodes: SearchTraceNode[]): PositionedNode[] {
    const limited = nodes.slice(0, 90);
    const byDepth = new Map<number, SearchTraceNode[]>();

    for (const n of limited) {
        const list = byDepth.get(n.depth) || [];
        list.push(n);
        byDepth.set(n.depth, list);
    }

    const posMap = new Map<number, THREE.Vector3>();
    const maxDepth = Math.max(1, ...Array.from(byDepth.keys()));
    const topY = 2.6;
    const levelStep = Math.min(0.85, 4.4 / maxDepth);

    for (const [depth, list] of byDepth.entries()) {
        if (depth === 0) {
            for (const n of list) {
                posMap.set(n.id, new THREE.Vector3(-2.3, topY, 0));
            }
            continue;
        }

        const count = list.length;
        list.forEach((n, idx) => {
            const parentPos = n.parentId !== null ? posMap.get(n.parentId) : undefined;
            const spread = Math.min(2.4, 0.55 + count * 0.24);
            const angle = count === 1 ? 0 : (idx / count) * Math.PI * 2 + depth * 0.7;
            const radius = count === 1 ? 0.15 : spread * (n.status === 'solution' ? 0.35 : 0.72);
            const baseX = parentPos ? parentPos.x * 0.65 + (-2.3) * 0.35 : -2.3;
            const baseZ = parentPos ? parentPos.z * 0.65 : 0;

            const x = THREE.MathUtils.clamp(baseX + Math.cos(angle) * radius, -5.0, 0.2);
            const z = THREE.MathUtils.clamp(baseZ + Math.sin(angle) * radius, -2.5, 2.5);
            const y = topY - depth * levelStep;

            posMap.set(n.id, new THREE.Vector3(x, y, z));
        });
    }

    return limited.map((node) => ({
        node,
        position: posMap.get(node.id) || new THREE.Vector3(-2.3, topY, 0),
    }));
}

function createTileTexture(
    letter: string,
    digit: number | undefined,
    isLeading: boolean,
    isSolved: boolean,
    theme: 'dark' | 'light'
): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    if (ctx) {
        const bgGrad = ctx.createLinearGradient(0, 0, 256, 256);
        if (isSolved) {
            bgGrad.addColorStop(0, theme === 'dark' ? '#064e3b' : '#d1fae5');
            bgGrad.addColorStop(1, theme === 'dark' ? '#0f172a' : '#ecfdf5');
        } else {
            bgGrad.addColorStop(0, theme === 'dark' ? '#1e293b' : '#f1f5f9');
            bgGrad.addColorStop(1, theme === 'dark' ? '#0f172a' : '#e2e8f0');
        }
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, 256, 256);

        // Border accent
        ctx.strokeStyle = isSolved ? '#10b981' : '#6366f1';
        ctx.lineWidth = 10;
        ctx.strokeRect(10, 10, 236, 236);

        // Leading badge
        if (isLeading) {
            ctx.fillStyle = '#f59e0b';
            ctx.font = 'bold 24px Inter, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText('≠0', 228, 42);
        }

        // Letter
        ctx.fillStyle = isSolved
            ? (theme === 'dark' ? '#6ee7b7' : '#047857')
            : (theme === 'dark' ? '#a5b4fc' : '#4f46e5');
        ctx.font = 'bold 74px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(letter, 128, 102);

        // Divider
        ctx.strokeStyle = theme === 'dark' ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.18)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(48, 128);
        ctx.lineTo(208, 128);
        ctx.stroke();

        // Digit or ?
        ctx.fillStyle = isSolved
            ? (theme === 'dark' ? '#ffffff' : '#065f46')
            : (theme === 'dark' ? '#94a3b8' : '#64748b');
        ctx.font = '800 84px "JetBrains Mono", monospace';
        ctx.fillText(digit !== undefined ? String(digit) : '?', 128, 214);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
}

export function SearchTree3D({ expression, result, solving, theme }: SearchTree3DProps) {
    const mountRef = useRef<HTMLDivElement>(null);
    const [webglSupported, setWebglSupported] = useState(true);
    const [autoOrbit, setAutoOrbit] = useState(true);
    const [replayTick, setReplayTick] = useState(0);
    const [resetCamTick, setResetCamTick] = useState(0);
    const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
    const [reducedMotion, setReducedMotion] = useState(false);

    const autoOrbitRef = useRef(autoOrbit);
    autoOrbitRef.current = autoOrbit;
    const reducedMotionRef = useRef(reducedMotion);
    reducedMotionRef.current = reducedMotion;

    const { letters, leading } = useMemo(() => extractLetters(expression), [expression]);

    const activeMapping: DigitMapping | undefined = useMemo(() => {
        if (result?.success && result.solutions.length > 0) {
            return result.solutions[0].mapping;
        }
        return undefined;
    }, [result]);

    const activeTrace: SearchTraceNode[] = useMemo(() => {
        if (result?.trace && result.trace.length > 0) {
            return result.trace;
        }
        return buildPreviewTrace(letters);
    }, [result, letters]);

    const traceSummary = useMemo(() => {
        let solutionCount = 0;
        let prunedCount = 0;
        let backtrackedCount = 0;
        for (const n of activeTrace) {
            if (n.status === 'solution') solutionCount++;
            else if (n.status === 'pruned') prunedCount++;
            else if (n.status === 'backtracked') backtrackedCount++;
        }
        return {
            total: activeTrace.length,
            solutionCount,
            prunedCount,
            backtrackedCount,
        };
    }, [activeTrace]);

    // Detect prefers-reduced-motion
    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        const update = () => setReducedMotion(mq.matches);
        update();
        mq.addEventListener?.('change', update);
        return () => mq.removeEventListener?.('change', update);
    }, []);

    // WebGL scene lifecycle & interactive camera
    const cameraStateRef = useRef({
        theta: 0.25,
        phi: 1.18,
        radius: 9.6,
        targetX: 0.2,
        targetY: 0.1,
    });

    useEffect(() => {
        cameraStateRef.current = {
            theta: 0.25,
            phi: 1.18,
            radius: 9.6,
            targetX: 0.2,
            targetY: 0.1,
        };
    }, [resetCamTick]);

    useEffect(() => {
        const container = mountRef.current;
        if (!container) return;

        let renderer: THREE.WebGLRenderer;
        try {
            renderer = new THREE.WebGLRenderer({
                antialias: true,
                alpha: true,
                powerPreference: 'high-performance',
            });
        } catch {
            setWebglSupported(false);
            return;
        }

        setWebglSupported(true);

        const disposableGeometries: THREE.BufferGeometry[] = [];
        const disposableMaterials: THREE.Material[] = [];
        const disposableTextures: THREE.Texture[] = [];

        const scene = new THREE.Scene();
        const width = Math.max(280, container.clientWidth || 560);
        const height = Math.max(220, container.clientHeight || 300);

        const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.touchAction = 'none';
        renderer.domElement.setAttribute('aria-label', '3D Backtracking Search Tree and Letter-Digit Tile Matrix');

        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        // Lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, theme === 'dark' ? 0.85 : 1.05);
        scene.add(ambientLight);

        const keyLight = new THREE.DirectionalLight(0xa5b4fc, 1.5);
        keyLight.position.set(5, 8, 7);
        scene.add(keyLight);

        const rimLight = new THREE.DirectionalLight(0x10b981, 0.9);
        rimLight.position.set(-6, -3, -5);
        scene.add(rimLight);

        // Subtle floor reference grid
        const gridColor1 = theme === 'dark' ? 0x334155 : 0xcbd5e1;
        const gridColor2 = theme === 'dark' ? 0x1e293b : 0xe2e8f0;
        const gridHelper = new THREE.GridHelper(13, 18, gridColor1, gridColor2);
        gridHelper.position.y = -2.4;
        if (Array.isArray(gridHelper.material)) {
            gridHelper.material.forEach((m) => {
                m.transparent = true;
                m.opacity = 0.35;
                disposableMaterials.push(m);
            });
        } else {
            gridHelper.material.transparent = true;
            gridHelper.material.opacity = 0.35;
            disposableMaterials.push(gridHelper.material);
        }
        disposableGeometries.push(gridHelper.geometry);
        scene.add(gridHelper);

        // Interactive mesh metadata for raycast hover
        const interactiveMeshes: THREE.Object3D[] = [];

        // ── 1. 3D Search Tree Group ────────────────────────────
        const treeGroup = new THREE.Group();
        scene.add(treeGroup);

        const positionedNodes = layoutSearchTree(activeTrace);
        const posById = new Map<number, THREE.Vector3>();
        for (const pn of positionedNodes) {
            posById.set(pn.node.id, pn.position);
        }

        const sphereGeo = new THREE.SphereGeometry(0.16, 20, 20);
        const rootGeo = new THREE.OctahedronGeometry(0.24, 1);
        disposableGeometries.push(sphereGeo, rootGeo);

        const nodeMeshes: Array<{ mesh: THREE.Mesh; revealOrder: number; baseScale: number; status: SearchNodeStatus }> = [];
        const edgeLines: Array<{ line: THREE.Line; revealOrder: number }> = [];

        positionedNodes.forEach(({ node, position }, idx) => {
            const color = STATUS_COLORS[node.status];
            const isSolution = node.status === 'solution' || node.status === 'root';
            const mat = new THREE.MeshStandardMaterial({
                color,
                emissive: color,
                emissiveIntensity: isSolution ? 0.55 : 0.22,
                roughness: 0.32,
                metalness: 0.45,
            });
            disposableMaterials.push(mat);

            const mesh = new THREE.Mesh(node.status === 'root' ? rootGeo : sphereGeo, mat);
            mesh.position.copy(position);
            const baseScale = node.status === 'solution' ? 1.18 : node.status === 'root' ? 1.15 : 0.85;
            mesh.scale.setScalar(reducedMotionRef.current ? baseScale : 0.01);

            const label = node.status === 'root'
                ? 'CSP Root'
                : `${node.letter || '?'} = ${node.digit !== undefined ? node.digit : '?'}`;
            mesh.userData = {
                title: label,
                detail: node.status === 'root'
                    ? `Starting search (${letters.length} variables)`
                    : `Depth ${node.depth} • Status: ${node.status}`,
                status: node.status,
            };

            treeGroup.add(mesh);
            interactiveMeshes.push(mesh);
            nodeMeshes.push({ mesh, revealOrder: idx, baseScale, status: node.status });

            if (node.parentId !== null) {
                const parentPos = posById.get(node.parentId);
                if (parentPos) {
                    const lineGeo = new THREE.BufferGeometry().setFromPoints([parentPos, position]);
                    const lineMat = new THREE.LineBasicMaterial({
                        color: node.status === 'solution' ? 0x10b981 : node.status === 'pruned' ? 0xf59e0b : 0x64748b,
                        transparent: true,
                        opacity: node.status === 'solution' ? 0.95 : 0.42,
                    });
                    disposableGeometries.push(lineGeo);
                    disposableMaterials.push(lineMat);

                    const line = new THREE.Line(lineGeo, lineMat);
                    line.visible = reducedMotionRef.current;
                    treeGroup.add(line);
                    edgeLines.push({ line, revealOrder: idx });
                }
            }
        });

        // ── 2. 3D Letter-Digit Tile Matrix ─────────────────────
        const matrixGroup = new THREE.Group();
        scene.add(matrixGroup);

        const displayLetters = letters.length > 0 ? letters : ['S', 'E', 'N', 'D'];
        const cols = displayLetters.length <= 4 ? 2 : displayLetters.length <= 6 ? 3 : 4;
        const tileGeo = new THREE.BoxGeometry(0.95, 0.95, 0.22);
        disposableGeometries.push(tileGeo);

        const tileMeshes: Array<{
            mesh: THREE.Mesh;
            targetY: number;
            targetRotY: number;
            index: number;
            isSolved: boolean;
        }> = [];

        const rows = Math.ceil(displayLetters.length / cols);
        displayLetters.forEach((letter, idx) => {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const assignedDigit = activeMapping ? activeMapping[letter] : undefined;
            const isSolved = assignedDigit !== undefined;
            const isLeading = leading.has(letter);

            const faceTex = createTileTexture(letter, assignedDigit, isLeading, isSolved, theme);
            disposableTextures.push(faceTex);

            const sideColor = isSolved ? 0x059669 : 0x4338ca;
            const sideMat = new THREE.MeshStandardMaterial({
                color: sideColor,
                roughness: 0.35,
                metalness: 0.6,
            });
            const faceMat = new THREE.MeshStandardMaterial({
                map: faceTex,
                roughness: 0.25,
                metalness: 0.2,
                emissive: isSolved ? 0x064e3b : 0x1e1b4b,
                emissiveIntensity: isSolved ? 0.35 : 0.15,
            });
            disposableMaterials.push(sideMat, faceMat);

            const mesh = new THREE.Mesh(tileGeo, [
                sideMat,
                sideMat,
                sideMat,
                sideMat,
                faceMat,
                faceMat,
            ]);

            const x = 1.45 + (col - (cols - 1) / 2) * 1.18;
            const y = ((rows - 1) / 2 - row) * 1.18 + 0.1;
            const z = 0.2;

            mesh.position.set(x, y, z);
            if (!reducedMotionRef.current && isSolved) {
                mesh.rotation.y = Math.PI;
            }

            mesh.userData = {
                title: `Tile ${letter} ${isSolved ? `→ ${assignedDigit}` : '→ ?'}`,
                detail: `${isLeading ? 'Leading letter (≠ 0)' : 'Standard digit (0-9)'}${isSolved ? ' • Assigned' : ' • Unassigned'}`,
                status: isSolved ? 'solution' : 'explored',
            };

            matrixGroup.add(mesh);
            interactiveMeshes.push(mesh);
            tileMeshes.push({
                mesh,
                targetY: y,
                targetRotY: 0,
                index: idx,
                isSolved,
            });
        });

        // ── Pointer & Wheel Orbit Controls ─────────────────────
        let isDragging = false;
        let lastX = 0;
        let lastY = 0;
        const raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();

        const domEl = renderer.domElement;

        const onPointerDown = (e: PointerEvent) => {
            isDragging = true;
            lastX = e.clientX;
            lastY = e.clientY;
            domEl.setPointerCapture?.(e.pointerId);
        };

        const onPointerMove = (e: PointerEvent) => {
            const rect = domEl.getBoundingClientRect();
            if (isDragging) {
                const dx = e.clientX - lastX;
                const dy = e.clientY - lastY;
                lastX = e.clientX;
                lastY = e.clientY;
                cameraStateRef.current.theta -= dx * 0.008;
                cameraStateRef.current.phi = THREE.MathUtils.clamp(
                    cameraStateRef.current.phi - dy * 0.008,
                    0.35,
                    Math.PI - 0.35
                );
                setHoverInfo(null);
                return;
            }

            // Raycast hover inspection
            if (rect.width > 0 && rect.height > 0) {
                pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
                raycaster.setFromCamera(pointer, camera);
                const hits = raycaster.intersectObjects(interactiveMeshes, false);
                if (hits.length > 0) {
                    const data = hits[0].object.userData as { title?: string; detail?: string; status?: string };
                    if (data.title) {
                        setHoverInfo({
                            title: data.title,
                            detail: data.detail || '',
                            status: data.status || 'explored',
                            x: e.clientX - rect.left,
                            y: e.clientY - rect.top,
                        });
                        domEl.style.cursor = 'pointer';
                        return;
                    }
                }
            }
            domEl.style.cursor = 'grab';
            setHoverInfo(null);
        };

        const onPointerUp = (e: PointerEvent) => {
            isDragging = false;
            domEl.releasePointerCapture?.(e.pointerId);
        };

        const onPointerLeave = () => {
            isDragging = false;
            setHoverInfo(null);
        };

        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            cameraStateRef.current.radius = THREE.MathUtils.clamp(
                cameraStateRef.current.radius + e.deltaY * 0.005,
                5.5,
                16.0
            );
        };

        domEl.addEventListener('pointerdown', onPointerDown);
        domEl.addEventListener('pointermove', onPointerMove);
        domEl.addEventListener('pointerup', onPointerUp);
        domEl.addEventListener('pointerleave', onPointerLeave);
        domEl.addEventListener('wheel', onWheel, { passive: false });

        // Resize handling
        const handleResize = () => {
            if (!container) return;
            const w = Math.max(240, container.clientWidth);
            const h = Math.max(200, container.clientHeight);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h, false);
        };

        const resizeObserver = typeof ResizeObserver !== 'undefined'
            ? new ResizeObserver(handleResize)
            : null;
        resizeObserver?.observe(container);
        window.addEventListener('resize', handleResize);

        // Animation loop
        let animId = 0;
        const startTime = performance.now();

        const animate = (now: number) => {
            animId = requestAnimationFrame(animate);
            const elapsed = (now - startTime) / 1000;
            const isReduced = reducedMotionRef.current;

            if (autoOrbitRef.current && !isDragging && !isReduced) {
                cameraStateRef.current.theta += 0.0022;
            }

            const { theta, phi, radius, targetX, targetY } = cameraStateRef.current;
            camera.position.x = targetX + radius * Math.sin(phi) * Math.sin(theta);
            camera.position.y = targetY + radius * Math.cos(phi);
            camera.position.z = radius * Math.sin(phi) * Math.cos(theta);
            camera.lookAt(targetX, targetY, 0);

            if (!isReduced) {
                // Staggered tree reveal
                const revealProgress = elapsed * 24;
                for (const item of nodeMeshes) {
                    const local = THREE.MathUtils.clamp(revealProgress - item.revealOrder * 0.45, 0, 1);
                    const pulse = item.status === 'solution'
                        ? 1 + Math.sin(elapsed * 3.2 + item.revealOrder) * 0.08
                        : 1;
                    item.mesh.scale.setScalar(Math.max(0.01, local * item.baseScale * pulse));
                }
                for (const edge of edgeLines) {
                    edge.line.visible = revealProgress >= edge.revealOrder * 0.45;
                }

                // Tile flip + gentle floating
                for (const tile of tileMeshes) {
                    const flipDelay = tile.index * 0.08;
                    const t = THREE.MathUtils.clamp((elapsed - flipDelay) * 2.4, 0, 1);
                    if (tile.isSolved) {
                        tile.mesh.rotation.y = THREE.MathUtils.lerp(Math.PI, tile.targetRotY, t);
                    }
                    tile.mesh.position.y = tile.targetY + Math.sin(elapsed * 1.8 + tile.index * 0.7) * 0.045;
                }
            }

            renderer.render(scene, camera);
        };

        animId = requestAnimationFrame(animate);

        return () => {
            cancelAnimationFrame(animId);
            resizeObserver?.disconnect();
            window.removeEventListener('resize', handleResize);
            domEl.removeEventListener('pointerdown', onPointerDown);
            domEl.removeEventListener('pointermove', onPointerMove);
            domEl.removeEventListener('pointerup', onPointerUp);
            domEl.removeEventListener('pointerleave', onPointerLeave);
            domEl.removeEventListener('wheel', onWheel);

            disposableGeometries.forEach((g) => g.dispose());
            disposableMaterials.forEach((m) => m.dispose());
            disposableTextures.forEach((t) => t.dispose());
            renderer.dispose();
        };
    }, [activeTrace, activeMapping, letters, leading, theme, replayTick]);

    return (
        <section className="viz-3d-card" aria-label="3D Search Tree and Letter Matrix Visualization">
            <div className="viz-3d-header">
                <div className="viz-3d-title-group">
                    <h3>3D Backtracking Search-Tree &amp; Tile Matrix</h3>
                    <span className="viz-3d-subtitle">
                        {solving
                            ? 'Computing CSP search space...'
                            : activeMapping
                                ? `Solved path highlighted • ${traceSummary.total} tree nodes (${traceSummary.prunedCount + traceSummary.backtrackedCount} pruned)`
                                : `Live CSP preview for ${letters.length} variables • Drag to orbit, scroll to zoom`}
                    </span>
                </div>
                <div className="viz-3d-controls">
                    <button
                        type="button"
                        className={`viz-btn ${autoOrbit ? 'active' : ''}`}
                        onClick={() => setAutoOrbit((v) => !v)}
                        title="Toggle automatic camera orbit"
                    >
                        {autoOrbit ? 'Pause Orbit' : 'Auto Orbit'}
                    </button>
                    <button
                        type="button"
                        className="viz-btn"
                        onClick={() => setReplayTick((t) => t + 1)}
                        title="Replay search tree reveal animation"
                    >
                        Replay
                    </button>
                    <button
                        type="button"
                        className="viz-btn"
                        onClick={() => setResetCamTick((t) => t + 1)}
                        title="Reset 3D camera"
                    >
                        Reset View
                    </button>
                </div>
            </div>

            <div className="viz-3d-stage">
                {webglSupported ? (
                    <div ref={mountRef} className="viz-3d-canvas-host" />
                ) : (
                    <div className="viz-3d-fallback">
                        <p>WebGL context unavailable — showing CSP topology summary ({traceSummary.total} nodes, {letters.length} variables).</p>
                    </div>
                )}

                {hoverInfo && (
                    <div
                        className="viz-3d-tooltip"
                        style={{
                            left: `${Math.min(Math.max(12, hoverInfo.x + 12), 260)}px`,
                            top: `${Math.max(12, hoverInfo.y - 36)}px`,
                        }}
                    >
                        <strong>{hoverInfo.title}</strong>
                        <span>{hoverInfo.detail}</span>
                    </div>
                )}
            </div>

            <div className="viz-3d-legend">
                <span className="legend-item">
                    <i className="legend-dot dot-root" /> Root
                </span>
                <span className="legend-item">
                    <i className="legend-dot dot-solution" /> Solution Path ({traceSummary.solutionCount})
                </span>
                <span className="legend-item">
                    <i className="legend-dot dot-explored" /> Explored
                </span>
                <span className="legend-item">
                    <i className="legend-dot dot-pruned" /> Pruned ({traceSummary.prunedCount})
                </span>
                <span className="legend-item">
                    <i className="legend-dot dot-backtracked" /> Backtracked ({traceSummary.backtrackedCount})
                </span>
            </div>
        </section>
    );
}
