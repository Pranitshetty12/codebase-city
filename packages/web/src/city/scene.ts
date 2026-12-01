import {
  AmbientLight, BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, DynamicDrawUsage, EdgesGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight, InstancedBufferAttribute,
  InstancedMesh, Line, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, ShadowMaterial, Shape, ShapeGeometry, Vector2, Vector3, WebGLRenderer, PCFSoftShadowMap, OctahedronGeometry,
} from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import type { Tokens } from '../lib/theme.ts';
import { streetPath } from './model.ts';
import type { CityData, Plot } from './model.ts';

export interface Mover {
  /** Milliseconds on the recording's clock. */
  at: number;
  path: readonly number[];
  failed: boolean;
}

export interface CityState {
  /** Buildings drawn in full. Null draws every building. */
  focus: ReadonlySet<string> | null;
  /** 0 is the model, 1 is the plan seen from above. */
  flat: boolean;
  requests: ReadonlyMap<string, number>;
  failed: ReadonlyMap<string, number>;
  burning: ReadonlySet<string>;
  selected: string | null;
  route: readonly string[];
  cracks: boolean;
}

export interface Label {
  id: string;
  kind: 'district' | 'building' | 'step';
  text: string;
  note: string | null;
  x: number;
  y: number;
  burning: boolean;
  selected: boolean;
  unknown: boolean;
}

export interface SceneEvents {
  pick: (id: string | null) => void;
  hover: (id: string | null, x: number, y: number) => void;
  labels: (labels: readonly Label[]) => void;
}

const FLIGHT = 450;
const IGNITE = 900;
const HOP = 420;
const MAX_MOVERS = 1400;
const ease = (t: number): number => 1 - (1 - t) ** 3;

interface Tween {
  from: number;
  to: number;
  start: number;
  ms: number;
  apply: (value: number) => void;
}

/** Windows, cracks and hatching are drawn on the facades by the fragment shader. */
function facade(material: MeshLambertMaterial, colors: { window: Color; fire: Color; ink: Color }): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uWindow: { value: colors.window }, uFire: { value: colors.fire }, uInk: { value: colors.ink } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aInfo;
attribute vec4 aMore;
varying vec4 vInfo;
varying vec4 vMore;
varying vec3 vSize;
varying vec3 vLocal;
varying vec3 vFace;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vInfo = aInfo;
vMore = aMore;
vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vLocal = (position + vec3(0.0, 0.5, 0.0)) * vSize;
vFace = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uWindow;
uniform vec3 uFire;
uniform vec3 uInk;
varying vec4 vInfo;
varying vec4 vMore;
varying vec3 vSize;
varying vec3 vLocal;
varying vec3 vFace;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wander(float y, float seed) {
  float a = floor(y * 5.0); float f = fract(y * 5.0);
  return mix(hash(vec2(a, seed)), hash(vec2(a + 1.0, seed)), f) - 0.5;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
bool side = abs(vFace.y) < 0.5;
float across = abs(vFace.x) > 0.5 ? vLocal.z : vLocal.x;
float seed = vMore.y;
// Unknown: diagonal hatching that can be seen through.
if (vMore.x > 0.5) {
  float stripe = fract((across + vLocal.y * 0.9 + (side ? 0.0 : vLocal.z)) * 4.0);
  if (stripe > 0.45) discard;
}
// The foot of each wall is a little darker, the way light falls on a model.
if (side) diffuseColor.rgb *= 0.80 + 0.20 * smoothstep(0.0, 0.5, vLocal.y);`)
      .replace('#include <opaque_fragment>', `
if (side && vMore.x < 0.5 && vSize.y > 0.3 && vMore.z > 0.5) {
  vec2 cell = vec2(across / 0.15, vLocal.y / 0.2);
  vec2 spot = fract(cell);
  bool pane = spot.x > 0.24 && spot.x < 0.76 && spot.y > 0.26 && spot.y < 0.78 && vLocal.y < vSize.y - 0.08 && vLocal.y > 0.08;
  if (pane) {
    float face = abs(vFace.x) > 0.5 ? (vFace.x > 0.0 ? 1.0 : 2.0) : (vFace.z > 0.0 ? 3.0 : 4.0);
    float chance = hash(floor(cell) + face * 17.0 + seed);
    if (chance < vInfo.x) outgoingLight = chance < vInfo.x * vInfo.y ? uFire : uWindow;
    else outgoingLight *= 0.86;
  }
  // Cracks: more and longer ones for riskier code.
  if (vInfo.z > 0.0) {
    for (int i = 0; i < 3; i++) {
      float n = float(i);
      if (vInfo.z < 0.34 * n + 0.1) break;
      float wide = abs(vFace.x) > 0.5 ? vSize.z : vSize.x;
      float center = (0.22 + 0.28 * n) * wide - 0.5 * wide + (wander(vLocal.y, seed + n * 7.0) * 0.22);
      float at = (abs(vFace.x) > 0.5 ? vLocal.z : vLocal.x);
      float reach = vSize.y * (0.45 + 0.5 * hash(vec2(seed, n)));
      if (vSize.y - vLocal.y < reach && abs(at - center) < 0.012 + 0.01 * vInfo.z) outgoingLight = mix(outgoingLight, uInk, 0.92);
    }
  }
}
#include <opaque_fragment>`);
  };
}

export class CityScene {
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(26, 1, 0.5, 900);
  readonly #controls: MapControls;
  readonly #events: SceneEvents;
  #tokens: Tokens;
  #data: CityData | null = null;
  #world = new Group();
  #bodies: InstancedMesh | null = null;
  #outlines: LineSegments | null = null;
  #flames: InstancedMesh | null = null;
  #queue: InstancedMesh | null = null;
  #movers: InstancedMesh | null = null;
  #routeLine: Group | null = null;
  #sun: DirectionalLight | null = null;
  #state: CityState | null = null;
  #height: Float32Array = new Float32Array(0);
  #target: Float32Array = new Float32Array(0);
  #fire: Float32Array = new Float32Array(0);
  #tweens = new Set<Tween>();
  #frame = 0;
  #moves: readonly Mover[] = [];
  #moving = false;
  #clock = 0;
  #speed = 1;
  #onTick: ((time: number) => void) | null = null;
  #lastFrame = 0;
  #hovered: string | null = null;
  #flying = false;
  #disposed = false;
  #size = { width: 1, height: 1 };
  still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Frames drawn since the scene began. */
  drawn = 0;

  constructor(canvas: HTMLCanvasElement, tokens: Tokens, events: SceneEvents) {
    this.#tokens = tokens;
    this.#events = events;
    this.#renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.type = PCFSoftShadowMap;
    this.#renderer.shadowMap.autoUpdate = false;
    this.#controls = new MapControls(this.#camera, canvas);
    Object.assign(this.#controls, { enableDamping: !this.still, dampingFactor: 0.14, zoomToCursor: true, minDistance: 5, maxDistance: 400, maxPolarAngle: 1.35, screenSpacePanning: false, zoomSpeed: 1.4 });
    this.#controls.addEventListener('change', () => this.invalidate());
    this.#scene.add(this.#world);
    canvas.addEventListener('pointermove', this.#pointerMove);
    canvas.addEventListener('pointerleave', this.#pointerLeave);
    canvas.addEventListener('pointerdown', this.#pointerDown);
    canvas.addEventListener('pointerup', this.#pointerUp);
    this.#light();
  }

  #light(): void {
    const t = this.#tokens;
    const ground = new Color(t.ground);
    this.#scene.background = ground;
    this.#scene.fog = new Fog(ground, 120, 520);
    for (const child of [...this.#scene.children]) if ('isLight' in child) this.#scene.remove(child);
    const dusk = t.ground.startsWith('#1');
    this.#scene.add(new HemisphereLight(dusk ? 0xb4c8de : 0xffffff, dusk ? 0x4b5867 : 0xcdd6dc, dusk ? 2.0 : 1.5), new AmbientLight(0xffffff, dusk ? 0.35 : 0.55));
    const sun = new DirectionalLight(dusk ? 0xffd2a6 : 0xffffff, dusk ? 2.7 : 1.35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 5;
    this.#sun = sun;
    this.#scene.add(sun, sun.target);
    this.#placeSun();
  }

  #placeSun(): void {
    const data = this.#data;
    const sun = this.#sun;
    if (!data || !sun) return;
    const r = data.radius;
    sun.target.position.set(data.center.x, 0, data.center.z);
    sun.position.set(data.center.x - r * 0.9, r * 0.95 + 8, data.center.z - r * 0.5);
    Object.assign(sun.shadow.camera, { left: -r * 1.15, right: r * 1.15, top: r * 1.15, bottom: -r * 1.15, near: 0.5, far: r * 4 + 40 });
    sun.shadow.camera.updateProjectionMatrix();
    this.#renderer.shadowMap.needsUpdate = true;
  }

  setTheme(tokens: Tokens): void {
    this.#tokens = tokens;
    this.#light();
    if (this.#data && this.#state) {
      const state = this.#state;
      this.setData(this.#data);
      this.setState(state, true);
    }
  }

  setData(data: CityData): void {
    const same = this.#data !== null && this.#data.plots.length === data.plots.length && this.#data.plots.every((plot, i) => plot.id === data.plots[i]!.id);
    const before = same ? this.#height.slice() : null;
    this.#data = data;
    this.#world.traverse((item) => {
      if (item instanceof Mesh || item instanceof LineSegments || item instanceof Line) {
        item.geometry.dispose();
        (Array.isArray(item.material) ? item.material : [item.material]).forEach((material) => material.dispose());
      }
    });
    this.#world.clear();
    this.#routeLine = null;
    const t = this.#tokens;
    const count = data.plots.length;
    const matrix = new Matrix4();
    const dusk = t.ground.startsWith('#1');

    const table = new Mesh(new PlaneGeometry(data.radius * 12, data.radius * 12).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: dusk ? 0.42 : 0.16 }));
    table.position.set(data.center.x, -0.09, data.center.z);
    table.receiveShadow = true;
    this.#world.add(table);

    // The drawing sheet under the model.
    const reach = Math.ceil(data.radius * 3);
    const grid: number[] = [];
    for (let i = -reach; i <= reach; i += 4.15) {
      grid.push(data.center.x + i, -0.085, data.center.z - reach, data.center.x + i, -0.085, data.center.z + reach);
      grid.push(data.center.x - reach, -0.085, data.center.z + i, data.center.x + reach, -0.085, data.center.z + i);
    }
    const sheet = new BufferGeometry();
    sheet.setAttribute('position', new Float32BufferAttribute(grid, 3));
    this.#world.add(new LineSegments(sheet, new LineBasicMaterial({ color: new Color(t.ground).lerp(new Color(t.line), 0.34) })));

    const plateGeometry = new BoxGeometry(3.5, 0.08, 3.5);
    const plates = new InstancedMesh(plateGeometry, new MeshLambertMaterial({ color: dusk ? new Color(t.panel).lerp(new Color(t.card), 0.1) : new Color(t.ground).lerp(new Color(t.line), 0.6) }), data.blocks.length);
    data.blocks.forEach((block, i) => plates.setMatrixAt(i, matrix.makeTranslation(block.x, -0.045, block.z)));
    plates.receiveShadow = true;
    this.#world.add(plates);
    const edge = new Float32Array(data.blocks.length * 24);
    data.blocks.forEach((block, i) => {
      const a = 1.75;
      const corners = [[-a, -a], [a, -a], [a, a], [-a, a]] as const;
      corners.forEach(([x, z], k) => {
        const [x2, z2] = corners[(k + 1) % 4]!;
        edge.set([block.x + x, 0, block.z + z, block.x + x2, 0, block.z + z2], i * 24 + k * 6);
      });
    });
    const lines = new BufferGeometry();
    lines.setAttribute('position', new BufferAttribute(edge, 3));
    this.#world.add(new LineSegments(lines, new LineBasicMaterial({ color: t.line })));

    const geometry = new BoxGeometry(1, 1, 1);
    const info = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
    const more = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute('aInfo', info);
    geometry.setAttribute('aMore', more);
    const material = new MeshLambertMaterial({ color: dusk ? 0xffffff : 0xe9ecee });
    facade(material, { window: new Color(t.window), fire: new Color(t.fire), ink: new Color(dusk ? '#12181f' : t.ink) });
    const bodies = new InstancedMesh(geometry, material, Math.max(1, count));
    bodies.instanceMatrix.setUsage(DynamicDrawUsage);
    bodies.castShadow = true;
    bodies.receiveShadow = true;
    bodies.frustumCulled = false;
    this.#bodies = bodies;
    this.#world.add(bodies);

    const outlineGeometry = new EdgesGeometry(new BoxGeometry(1.14, 0.02, 1.14));
    this.#outlines = new LineSegments(outlineGeometry, new LineBasicMaterial({ color: t.plan }));
    this.#outlines.visible = false;
    this.#world.add(this.#outlines);

    // Flames are flat pieces of card, folded, so they belong to the model.
    const shape = new Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.42, 0.04, 0.42, 0.42, 0.2, 0.62);
    shape.bezierCurveTo(0.22, 0.46, 0.12, 0.42, 0.1, 0.34);
    shape.bezierCurveTo(0.1, 0.62, -0.04, 0.82, 0.02, 1.05);
    shape.bezierCurveTo(-0.22, 0.86, -0.12, 0.62, -0.2, 0.46);
    shape.bezierCurveTo(-0.24, 0.54, -0.22, 0.6, -0.26, 0.66);
    shape.bezierCurveTo(-0.46, 0.4, -0.4, 0.04, 0, 0);
    const flame = new ShapeGeometry(shape, 8);
    const turned = [0, Math.PI / 3, (Math.PI * 2) / 3].map((angle) => flame.clone().rotateY(angle));
    const positions: number[] = [];
    const indices: number[] = [];
    for (const part of turned) {
      const offset = positions.length / 3;
      positions.push(...part.getAttribute('position').array);
      indices.push(...Array.from(part.getIndex()!.array, (value) => value + offset));
    }
    const flames = new BufferGeometry();
    flames.setAttribute('position', new Float32BufferAttribute(positions, 3));
    flames.setIndex(indices);
    this.#flames = new InstancedMesh(flames, new MeshBasicMaterial({ color: t.fire, side: DoubleSide, fog: false }), 64);
    this.#flames.count = 0;
    this.#flames.frustumCulled = false;
    this.#world.add(this.#flames);

    this.#queue = new InstancedMesh(new OctahedronGeometry(0.1), new MeshBasicMaterial({ color: t.fire, fog: false }), 400);
    this.#queue.count = 0;
    this.#queue.frustumCulled = false;
    this.#movers = new InstancedMesh(new OctahedronGeometry(0.085), new MeshBasicMaterial({ color: 0xffffff, fog: false }), MAX_MOVERS);
    this.#movers.instanceMatrix.setUsage(DynamicDrawUsage);
    this.#movers.setColorAt(0, new Color());
    this.#movers.count = 0;
    this.#movers.frustumCulled = false;
    this.#world.add(this.#queue, this.#movers);

    this.#height = before ?? new Float32Array(count);
    this.#target = new Float32Array(count);
    this.#fire = new Float32Array(count);
    this.#placeSun();
    this.invalidate();
  }

  get data(): CityData | null {
    return this.#data;
  }

  setState(state: CityState, instant = false): void {
    const previous = this.#state;
    this.#state = state;
    const data = this.#data;
    const bodies = this.#bodies;
    if (!data || !bodies) return;
    const info = bodies.geometry.getAttribute('aInfo') as InstancedBufferAttribute;
    const more = bodies.geometry.getAttribute('aMore') as InstancedBufferAttribute;
    const busiest = Math.max(1, ...state.requests.values());
    const t = this.#tokens;
    const dusk = t.ground.startsWith('#1');
    const card = new Color(t.card);
    const quiet = new Color(t.card).lerp(new Color(dusk ? t.panel : t.line), dusk ? 0.72 : 0.5);
    const fog = new Color(t.fog);
    const color = new Color();
    data.plots.forEach((plot, i) => {
      const full = state.focus === null || state.focus.has(plot.id) || state.selected === plot.id;
      const requests = state.requests.get(plot.id) ?? 0;
      const failed = state.failed.get(plot.id) ?? 0;
      const burning = state.burning.has(plot.id);
      const activity = requests === 0 ? 0 : 0.12 + 0.8 * (Math.log1p(requests) / Math.log1p(busiest));
      info.setXYZW(i, full ? activity : 0, burning && requests > 0 ? Math.max(0.5, failed / requests) : 0, full && state.cracks && plot.risk !== null && plot.risk >= 75 ? 0.25 + (plot.risk - 75) / 33 : 0, 0);
      more.setXYZW(i, plot.unknown ? 1 : 0, (i * 0.618) % 1 * 50, full && !plot.table ? 1 : 0, 0);
      this.#target[i] = plot.height === 0 ? 0 : state.flat ? 0.05 : full ? plot.height : 0.05;
      color.copy(plot.unknown ? fog : full ? card : quiet);
      if (plot.table && full) color.lerp(new Color(t.plan), 0.28);
      if (state.flat && full && activity > 0 && !plot.unknown) color.lerp(new Color(t.window), activity * 0.75);
      bodies.setColorAt(i, color);
      if (burning && !(previous?.burning.has(plot.id) ?? false)) this.#tween(0, 1, instant ? 0 : IGNITE, (value) => { this.#fire[i] = value; this.#placeFlames(); });
      else if (!burning && (previous?.burning.has(plot.id) ?? false)) this.#tween(1, 0, instant ? 0 : IGNITE, (value) => { this.#fire[i] = value; this.#placeFlames(); });
    });
    info.needsUpdate = true;
    more.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    this.#placeQueue();
    this.#placeRoute(previous?.route !== state.route || previous?.focus !== state.focus);
    const start = this.#height.slice();
    const changed = start.some((value, i) => Math.abs(value - this.#target[i]!) > 0.001);
    if (changed) {
      this.#tween(0, 1, instant ? 0 : FLIGHT, (value) => {
        for (let i = 0; i < start.length; i++) this.#height[i] = start[i]! + (this.#target[i]! - start[i]!) * value;
        this.#placeBodies();
      });
    } else this.#placeBodies();
    this.#placeSelection();
    this.invalidate();
  }

  #placeBodies(): void {
    const data = this.#data;
    const bodies = this.#bodies;
    if (!data || !bodies) return;
    const matrix = new Matrix4();
    data.plots.forEach((plot, i) => {
      const height = Math.max(0.0001, this.#height[i]!);
      matrix.makeScale(plot.width, height, plot.width);
      matrix.setPosition(plot.x, height / 2, plot.z);
      bodies.setMatrixAt(i, matrix);
    });
    bodies.instanceMatrix.needsUpdate = true;
    bodies.computeBoundingSphere();
    this.#renderer.shadowMap.needsUpdate = true;
    this.#placeFlames();
    this.#placeSelection();
  }

  #placeFlames(): void {
    const data = this.#data;
    const flames = this.#flames;
    if (!data || !flames) return;
    const matrix = new Matrix4();
    let n = 0;
    data.plots.forEach((plot, i) => {
      const size = this.#fire[i]!;
      if (size <= 0.001 || n >= 60) return;
      if (this.#state?.flat) {
        // Seen from above, the flame lies on its side so that its outline can be read.
        matrix.makeRotationX(-Math.PI / 2).scale(new Vector3(size * 0.9, size * 0.9, size * 0.9));
        matrix.setPosition(plot.x, this.#height[i]! + 0.05, plot.z + 0.45);
        flames.setMatrixAt(n++, matrix);
        return;
      }
      const spread = plot.width * 0.26;
      for (const [dx, dz, k] of [[0, 0, 1.15], [-spread, spread, 0.7], [spread, -spread * 0.6, 0.6]] as const) {
        matrix.makeScale(k * size, k * size, k * size);
        matrix.setPosition(plot.x + dx, this.#height[i]!, plot.z + dz);
        flames.setMatrixAt(n++, matrix);
      }
    });
    flames.count = n;
    flames.instanceMatrix.needsUpdate = true;
  }

  /** Failing requests wait in the street in front of the building that fails them. */
  #placeQueue(): void {
    const data = this.#data;
    const state = this.#state;
    const queue = this.#queue;
    if (!data || !state || !queue) return;
    const matrix = new Matrix4();
    let n = 0;
    for (const id of state.burning) {
      const plot = data.plots[data.index.get(id) ?? -1];
      if (!plot) continue;
      const count = Math.min(48, state.failed.get(id) ?? 0);
      for (let i = 0; i < count && n < 400; i++) {
        const row = Math.floor(i / 12);
        matrix.makeTranslation(plot.x + plot.width / 2 + 0.16 + row * 0.2, 0.1, plot.z - 0.9 + (i % 12) * 0.2);
        queue.setMatrixAt(n++, matrix);
      }
    }
    queue.count = n;
    queue.instanceMatrix.needsUpdate = true;
  }

  #placeRoute(rebuild: boolean): void {
    const data = this.#data;
    const state = this.#state;
    if (!rebuild || !data || !state) return;
    if (this.#routeLine) {
      this.#world.remove(this.#routeLine);
      this.#routeLine.traverse((item) => {
        if (item instanceof Mesh) {
          item.geometry.dispose();
          (item.material as MeshBasicMaterial).dispose();
        }
      });
      this.#routeLine = null;
    }
    const plots = state.route.map((id) => data.plots[data.index.get(id) ?? -1]).filter((plot): plot is Plot => plot !== undefined);
    if (plots.length < 2) return;
    const group = new Group();
    const material = new MeshBasicMaterial({ color: this.#tokens.plan });
    const seen = new Set<string>();
    for (let i = 1; i < plots.length; i++) {
      const points = streetPath(plots[i - 1]!, plots[i]!);
      for (let k = 1; k < points.length; k++) {
        const a = points[k - 1]!;
        const b = points[k]!;
        const length = Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
        const key = `${a.x.toFixed(2)},${a.z.toFixed(2)},${b.x.toFixed(2)},${b.z.toFixed(2)}`;
        if (length < 0.01 || seen.has(key)) continue;
        seen.add(key);
        const strip = new Mesh(new BoxGeometry(Math.abs(a.x - b.x) + 0.07, 0.03, Math.abs(a.z - b.z) + 0.07), material);
        strip.position.set((a.x + b.x) / 2, 0.075, (a.z + b.z) / 2);
        group.add(strip);
      }
    }
    this.#routeLine = group;
    this.#world.add(group);
  }

  #placeSelection(): void {
    const data = this.#data;
    const outline = this.#outlines;
    if (!data || !outline) return;
    const plot = data.plots[data.index.get(this.#state?.selected ?? this.#hovered ?? '') ?? -1];
    outline.visible = plot !== undefined;
    if (!plot) return;
    const i = data.index.get(plot.id)!;
    outline.scale.set(plot.width, 1, plot.width);
    outline.position.set(plot.x, Math.max(0.06, this.#height[i]!) + 0.02, plot.z);
  }

  /** Moving requests. The clock runs on the recording's time. */
  setMoves(moves: readonly Mover[], options: { playing: boolean; time: number; speed: number; onTick: ((time: number) => void) | null }): void {
    this.#moves = moves;
    this.#clock = options.time;
    this.#speed = options.speed;
    this.#onTick = options.onTick;
    this.#moving = options.playing && !this.still;
    this.#placeMovers();
    this.invalidate();
  }

  #placeMovers(): void {
    const data = this.#data;
    const movers = this.#movers;
    if (!data || !movers) return;
    if (!this.#moving) {
      if (movers.count !== 0) movers.count = 0;
      return;
    }
    const matrix = new Matrix4();
    const warm = new Color(this.#tokens.window);
    const hot = new Color(this.#tokens.fire);
    const hop = HOP * this.#speed;
    let n = 0;
    // Moves are sorted by time, so only the recent part is looked at.
    let low = 0;
    let high = this.#moves.length;
    const oldest = this.#clock - hop * 14;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.#moves[middle]!.at < oldest) low = middle + 1;
      else high = middle;
    }
    for (let m = low; m < this.#moves.length && n < MAX_MOVERS; m++) {
      const move = this.#moves[m]!;
      const age = this.#clock - move.at;
      if (age < 0) break;
      const progress = age / hop;
      const leg = Math.floor(progress);
      if (leg >= move.path.length - 1) continue;
      const a = data.plots[move.path[leg]!];
      const b = data.plots[move.path[leg + 1]!];
      if (!a || !b) continue;
      const points = streetPath(a, b);
      let total = 0;
      for (let k = 1; k < points.length; k++) total += Math.abs(points[k]!.x - points[k - 1]!.x) + Math.abs(points[k]!.z - points[k - 1]!.z);
      let left = (progress - leg) * total;
      let x = b.x;
      let z = b.z;
      for (let k = 1; k < points.length; k++) {
        const p = points[k - 1]!;
        const q = points[k]!;
        const length = Math.abs(q.x - p.x) + Math.abs(q.z - p.z);
        if (left <= length && length > 0) {
          x = p.x + ((q.x - p.x) * left) / length;
          z = p.z + ((q.z - p.z) * left) / length;
          break;
        }
        left -= length;
      }
      matrix.makeTranslation(x + ((m % 5) - 2) * 0.05, 0.14, z + ((m % 3) - 1) * 0.06);
      movers.setMatrixAt(n, matrix);
      movers.setColorAt(n, move.failed && leg >= move.path.length - 3 ? hot : warm);
      n++;
    }
    movers.count = n;
    movers.instanceMatrix.needsUpdate = true;
    if (movers.instanceColor) movers.instanceColor.needsUpdate = true;
  }

  resize(width: number, height: number): void {
    if (width < 2 || height < 2) return;
    this.#size = { width, height };
    this.#renderer.setSize(width, height, false);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.invalidate();
  }

  /** Flies until the given buildings fill the view. Nothing given means the whole city. */
  flyTo(ids: readonly string[] | null, options: { instant?: boolean; margin?: number; turn?: number } = {}): void {
    const data = this.#data;
    if (!data) return;
    const plots = ids?.map((id) => data.plots[data.index.get(id) ?? -1]).filter((plot): plot is Plot => plot !== undefined) ?? [];
    const flat = this.#state?.flat ?? false;
    const shown = plots.length > 0 ? plots : data.plots.filter((plot) => plot.height > 0);
    const polar = flat ? 0.02 : plots.length > 0 ? 0.95 : 1.06;
    const corners: Vector3[] = [];
    const room = plots.length === 1 ? 2.2 : 0.75;
    for (const plot of shown) {
      const top = flat ? 0.05 : plot.height + (plots.length > 0 ? 1.1 : 0.2);
      for (const dx of [-room, room]) for (const dz of [-room, room]) corners.push(new Vector3(plot.x + dx, 0, plot.z + dz), new Vector3(plot.x + dx, top, plot.z + dz));
    }
    // Two ways to look, a quarter turn apart. The one that shows the buildings larger wins.
    const fits = (options.turn === undefined ? (flat ? [0] : [-0.62, 0.95]) : [options.turn]).map((angle) => this.#fit(corners, angle, polar));
    const best = fits.reduce((one, other) => (other.distance < one.distance * 0.97 ? other : one));
    const { target, toward } = best;
    const distance = best.distance * (options.margin ?? 1);
    const position = target.clone().addScaledVector(toward, distance);
    const from = this.#camera.position.clone();
    const fromTarget = this.#controls.target.clone();
    const first = from.lengthSq() < 0.01;
    this.#flying = true;
    this.#tween(0, 1, options.instant || first ? 0 : FLIGHT + 250, (value) => {
      this.#camera.position.lerpVectors(from, position, value);
      this.#controls.target.lerpVectors(fromTarget, target, value);
      this.#controls.update();
      if (value === 1) this.#flying = false;
    });
  }

  /** The smallest distance at which every corner is inside the frame, from one direction. */
  #fit(corners: readonly Vector3[], angle: number, polar: number): { target: Vector3; toward: Vector3; distance: number } {
    const toward = new Vector3(Math.sin(polar) * Math.sin(angle), Math.cos(polar), Math.sin(polar) * Math.cos(angle));
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), toward).normalize();
    const up = new Vector3().crossVectors(toward, right);
    const tanY = Math.tan((this.#camera.fov * Math.PI) / 360) * 0.94;
    const tanX = tanY * this.#camera.aspect;
    const target = new Vector3(this.#data!.center.x, 0, this.#data!.center.z);
    let distance = 8;
    for (let pass = 0; pass < 4; pass++) {
      let left = Infinity;
      let rightmost = -Infinity;
      let low = Infinity;
      let high = -Infinity;
      for (const corner of corners) {
        const p = corner.clone().sub(target);
        const x = p.dot(right);
        const y = p.dot(up);
        left = Math.min(left, x);
        rightmost = Math.max(rightmost, x);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
      target.addScaledVector(right, (left + rightmost) / 2).addScaledVector(up, (low + high) / 2);
      distance = 6;
      for (const corner of corners) {
        const p = corner.clone().sub(target);
        const depth = p.dot(toward);
        distance = Math.max(distance, Math.abs(p.dot(right)) / tanX + depth, Math.abs(p.dot(up)) / tanY + depth);
      }
    }
    return { target, toward, distance };
  }

  pan(dx: number, dz: number): void {
    const distance = this.#camera.position.distanceTo(this.#controls.target);
    const forward = new Vector3().subVectors(this.#controls.target, this.#camera.position).setY(0).normalize();
    const right = new Vector3(-forward.z, 0, forward.x);
    const move = right.multiplyScalar(dx * distance * 0.08).add(forward.multiplyScalar(-dz * distance * 0.08));
    this.#camera.position.add(move);
    this.#controls.target.add(move);
    this.#controls.update();
    this.invalidate();
  }

  zoom(factor: number): void {
    const offset = new Vector3().subVectors(this.#camera.position, this.#controls.target);
    offset.setLength(Math.min(400, Math.max(5, offset.length() * factor)));
    this.#camera.position.copy(this.#controls.target).add(offset);
    this.#controls.update();
    this.invalidate();
  }

  turn(angle: number): void {
    const offset = new Vector3().subVectors(this.#camera.position, this.#controls.target).applyAxisAngle(new Vector3(0, 1, 0), angle);
    this.#camera.position.copy(this.#controls.target).add(offset);
    this.#controls.update();
    this.invalidate();
  }

  get distance(): number {
    return this.#camera.position.distanceTo(this.#controls.target);
  }

  /** Where the camera looks, for the small map. */
  get view(): { x: number; z: number; reach: number } {
    return { x: this.#controls.target.x, z: this.#controls.target.z, reach: this.distance * Math.tan((this.#camera.fov * Math.PI) / 360) };
  }

  lookAt(x: number, z: number): void {
    const move = new Vector3(x - this.#controls.target.x, 0, z - this.#controls.target.z);
    this.#camera.position.add(move);
    this.#controls.target.add(move);
    this.#controls.update();
    this.invalidate();
  }

  #tween(from: number, to: number, ms: number, apply: (value: number) => void): void {
    if (ms === 0 || this.still) {
      apply(to);
      this.invalidate();
      return;
    }
    this.#tweens.add({ from, to, start: this.#now(), ms, apply });
    this.invalidate();
  }

  #fixedTime: number | null = null;

  /** Replaces the real clock, so that a recording can step one frame at a time. */
  step(ms: number): void {
    this.#fixedTime = (this.#fixedTime ?? performance.now()) + ms;
    this.#tick(this.#fixedTime);
  }

  #now(): number {
    return this.#fixedTime ?? performance.now();
  }

  invalidate(): void {
    if (this.#frame || this.#disposed || this.#fixedTime !== null) return;
    this.#frame = requestAnimationFrame((time) => {
      this.#frame = 0;
      this.#tick(time);
    });
  }

  #tick(time: number): void {
    const gap = this.#lastFrame === 0 ? 16 : time - this.#lastFrame;
    this.#lastFrame = time;
    for (const tween of [...this.#tweens]) {
      const t = Math.min(1, Math.max(0, (time - tween.start) / tween.ms));
      if (t === 1) this.#tweens.delete(tween);
      tween.apply(t === 1 ? tween.to : tween.from + (tween.to - tween.from) * ease(t));
    }
    if (this.#moving) {
      this.#clock += Math.min(64, gap) * this.#speed;
      this.#placeMovers();
      this.#onTick?.(this.#clock);
    }
    this.#controls.update();
    this.#renderer.render(this.#scene, this.#camera);
    this.drawn++;
    this.#labels();
    if (this.#tweens.size > 0 || this.#moving) this.invalidate();
    else this.#lastFrame = 0;
  }

  #labels(): void {
    const data = this.#data;
    const state = this.#state;
    if (!data || !state) return;
    const { width, height } = this.#size;
    const labels: Label[] = [];
    const point = new Vector3();
    const project = (x: number, y: number, z: number): { x: number; y: number; depth: number } | null => {
      point.set(x, y, z).project(this.#camera);
      if (point.z > 1 || Math.abs(point.x) > 1.02 || Math.abs(point.y) > 1.02) return null;
      return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height, depth: point.z };
    };
    const taken: [number, number, number, number][] = [];
    const free = (x: number, y: number, text: string, big: boolean): boolean => {
      const w = text.length * (big ? 7.6 : 6.6) + 16;
      const h = big ? 22 : 20;
      const box: [number, number, number, number] = [x - w / 2, y - h, x + w / 2, y];
      if (box[0] < 2 || box[2] > width - 2 || box[1] < 2) return false;
      if (taken.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) return false;
      taken.push(box);
      return true;
    };
    /** Important labels try a few places before they are given up. */
    const spot = (x: number, y: number, text: string, big: boolean, keen: boolean): { x: number; y: number } | null => {
      for (const [dx, dy] of keen ? [[0, 0], [0, -22], [0, 46], [-70, 0], [70, 0], [-70, 24], [70, 24], [0, -44]] as const : [[0, 0]] as const) if (free(x + dx, y + dy, text, big)) return { x: x + dx, y: y + dy };
      return null;
    };
    const base = (plot: Plot): string => plot.path.slice(plot.path.lastIndexOf('/') + 1);
    const twice = new Set<string>();
    const names = new Set<string>();
    for (const plot of data.plots) (names.has(base(plot).toLowerCase()) ? twice : names).add(base(plot).toLowerCase());
    // Two files with one name are told apart by their folder.
    const name = (plot: Plot): string => (plot.table ? `table ${plot.path}` : twice.has(base(plot).toLowerCase()) ? plot.path.split('/').slice(-2).join('/') : base(plot));
    const push = (plot: Plot, kind: Label['kind'], note: string | null): void => {
      const i = data.index.get(plot.id)!;
      const burning = state.burning.has(plot.id);
      const at = project(plot.x, this.#height[i]! + (burning && !state.flat ? 1.4 * this.#fire[i]! : 0.12), state.flat ? plot.z - 0.45 : plot.z);
      const text = name(plot);
      const put = at && spot(at.x, at.y, note ? `${text}  ${note}` : text, burning, kind === 'step' || burning);
      if (!put) return;
      labels.push({ id: plot.id, kind, text, note, x: Math.round(put.x), y: Math.round(put.y), burning, selected: state.selected === plot.id, unknown: plot.unknown });
    };
    const done = new Set<string>();
    const add = (id: string | null, kind: Label['kind'] = 'building', note: string | null = null): void => {
      const plot = id === null ? undefined : data.plots[data.index.get(id) ?? -1];
      if (!plot || done.has(plot.id) || plot.height === 0) return;
      done.add(plot.id);
      push(plot, kind, note);
    };
    for (const id of state.burning) add(id, 'building', 'failing');
    add(state.selected);
    add(this.#hovered);
    const steps = state.route.filter((id, i, list) => list.indexOf(id) === i);
    steps.forEach((id, i) => add(id, 'step', String(i + 1)));
    const perUnit = height / (2 * this.distance * Math.tan((this.#camera.fov * Math.PI) / 360));
    if (state.focus === null && perUnit < 46) {
      for (const district of [...data.districts].sort((a, b) => b.count - a.count)) {
        const at = project(district.x, 0, district.top - 0.15);
        if (at && free(at.x, at.y, district.name, true)) labels.push({ id: `district:${district.name}`, kind: 'district', text: district.name, note: String(district.count), x: Math.round(at.x), y: Math.round(at.y), burning: false, selected: false, unknown: false });
      }
    }
    const open = state.focus === null ? perUnit >= 34 : true;
    if (open) {
      const list = data.plots.filter((plot) => !done.has(plot.id) && (state.focus === null || state.focus.has(plot.id)));
      const target = this.#controls.target;
      list.sort((a, b) => Math.hypot(a.x - target.x, a.z - target.z) - Math.hypot(b.x - target.x, b.z - target.z));
      for (const plot of list.slice(0, 60)) add(plot.id);
    }
    this.#events.labels(labels);
  }

  #ray(event: PointerEvent): string | null {
    const bodies = this.#bodies;
    const data = this.#data;
    if (!bodies || !data) return null;
    const box = this.#renderer.domElement.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1), this.#camera);
    const hit = ray.intersectObject(bodies)[0];
    const plot = hit?.instanceId === undefined ? undefined : data.plots[hit.instanceId];
    return plot && plot.height > 0 ? plot.id : null;
  }

  #down: { x: number; y: number } | null = null;
  #pointerDown = (event: PointerEvent): void => {
    this.#down = { x: event.clientX, y: event.clientY };
  };
  #pointerUp = (event: PointerEvent): void => {
    const down = this.#down;
    this.#down = null;
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) < 5 && event.button === 0) this.#events.pick(this.#ray(event));
  };
  #pointerMove = (event: PointerEvent): void => {
    // While dragging or flying the pointer is not asking about a building.
    if (this.#down || this.#flying || event.pointerType === 'touch') return;
    const id = this.#ray(event);
    const box = this.#renderer.domElement.getBoundingClientRect();
    if (id !== this.#hovered) {
      this.#hovered = id;
      this.#renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
      this.#placeSelection();
      this.invalidate();
    }
    this.#events.hover(id, event.clientX - box.left, event.clientY - box.top);
  };
  #pointerLeave = (): void => {
    this.#hovered = null;
    this.#placeSelection();
    this.#events.hover(null, 0, 0);
    this.invalidate();
  };

  /** A picture of the current view. */
  picture(): string {
    this.#renderer.render(this.#scene, this.#camera);
    return this.#renderer.domElement.toDataURL('image/png');
  }

  /** Requests on the streets in the last frame. */
  get movingCount(): number {
    return this.#movers?.count ?? 0;
  }

  get info(): { calls: number; triangles: number } {
    return { calls: this.#renderer.info.render.calls, triangles: this.#renderer.info.render.triangles };
  }

  dispose(): void {
    this.#disposed = true;
    cancelAnimationFrame(this.#frame);
    const canvas = this.#renderer.domElement;
    canvas.removeEventListener('pointermove', this.#pointerMove);
    canvas.removeEventListener('pointerleave', this.#pointerLeave);
    canvas.removeEventListener('pointerdown', this.#pointerDown);
    canvas.removeEventListener('pointerup', this.#pointerUp);
    this.#controls.dispose();
    this.#world.traverse((item) => {
      if (item instanceof Mesh || item instanceof LineSegments) {
        item.geometry.dispose();
        (Array.isArray(item.material) ? item.material : [item.material]).forEach((material) => material.dispose());
      }
    });
    this.#renderer.dispose();
  }
}
