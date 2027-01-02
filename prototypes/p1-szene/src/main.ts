import {
  createDocument,
  execute,
  newId,
  planOfLevel,
  startHistory,
  wallsAroundRoom,
  type Command,
} from '@interior-studio/core';
import { applyCamera, frame, orbit, SceneModel } from '@interior-studio/render/model';
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  WebGLRenderer,
} from 'three';

/**
 * Misst mit der Szene der App: Raum 12 x 10 m mit 40 Möbelmodellen und Schatten. Das Lesen eines
 * Bildpunkts nach jedem Bild erzwingt, dass die Grafikkarte fertig ist.
 */
const AT = '2027-01-02T09:00:00.000Z';
const levelId = newId();
const run = (commands: Command[]) =>
  commands.reduce(
    (history, command) => execute(history, command, AT),
    startHistory(createDocument({ id: newId(), number: 'P1', title: 'P1', at: AT })),
  );

function build(triangles: number, copies: number, shared: boolean) {
  const per = triangles / copies;
  const segments = Math.max(4, Math.round(Math.sqrt(per / 2)));
  const models = new Map<string, Group>();
  const bodies = Array.from({ length: copies }, (_, i): Command => {
    const sha256 = String(shared ? 0 : i).padStart(64, '0');
    if (!models.has(sha256)) {
      const sphere = new SphereGeometry(0.4, segments, segments);
      const mesh = new Mesh(sphere, new MeshStandardMaterial({ color: '#99775a' }));
      mesh.position.y = 0.4;
      const model = new Group();
      model.add(mesh);
      model.userData.size = [800, 800, 800];
      models.set(sha256, model);
    }
    return {
      type: 'addBody',
      id: newId(),
      definitionId: newId(),
      definition: { kind: 'model', name: `M${i}`, size: [800, 800, 800], sha256 },
      levelId,
      position: [1000 + (i % 8) * 1400, 1000 + Math.floor(i / 8) * 1800, 0],
      rotation: i * 13,
    };
  });
  const history = run([
    { type: 'addLevel', id: levelId, name: 'EG', elevation: 0, height: 2500 },
    {
      type: 'addWalls',
      levelId,
      walls: wallsAroundRoom(undefined, [0, 0], [12_000, 10_000], 200).map((wall) => ({
        ...wall,
        id: newId(),
      })),
    },
    ...bodies,
  ]);
  return { plan: planOfLevel(history.document, levelId)!, models };
}

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const p95 = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.95)]!;

async function measure() {
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(1600, 1000, false);
  renderer.shadowMap.enabled = true;
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const device: unknown = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  const rows: object[] = [{ device, size: '1600 x 1000' }];
  for (const [triangles, shared] of [
    [50_000, false],
    [1_000_000, true],
    [1_000_000, false],
  ] as const) {
    const { plan, models } = build(triangles, 40, shared);
    const model = new SceneModel();
    const t0 = performance.now();
    model.update(plan, { models });
    const buildMs = performance.now() - t0;
    const scene = new Scene();
    const sun = new DirectionalLight('#ffffff', 2);
    sun.position.set(8, 16, 4);
    sun.target.position.set(6, 0, -5);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, far: 50 });
    sun.shadow.mapSize.set(2048, 2048);
    scene.add(model.root, new HemisphereLight('#ffffff', '#b9ada0', 1.6), sun, sun.target);
    const camera = new PerspectiveCamera();
    let state = frame(model.bounds()!, 'corner', 1.6);
    const pixel = new Uint8Array(4);
    const draw = () => {
      state = orbit(state, 0.02, 0);
      applyCamera(camera, state, 1.6);
      const from = performance.now();
      renderer.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - from;
    };
    for (let i = 0; i < 10; i += 1) draw();
    const frames: number[] = [];
    for (let i = 0; i < 120; i += 1) {
      frames.push(draw());
      if (i % 20 === 0) await new Promise((resolve) => setTimeout(resolve));
    }
    const picks = Array.from({ length: 50 }, (_, i) => {
      const from = performance.now();
      model.pick(camera, [Math.sin(i) * 0.6, Math.cos(i * 7) * 0.6]);
      return performance.now() - from;
    });
    const edit = performance.now();
    model.update(plan, { models, selected: new Set([plan.bodies[0]!.placement.id]) });
    rows.push({
      triangles: renderer.info.render.triangles,
      shared,
      buildMs,
      frameMedianMs: median(frames),
      frameP95Ms: p95(frames),
      pickP95Ms: p95(picks),
      selectMs: performance.now() - edit,
    });
    model.dispose();
  }
  return rows;
}

document.querySelector('#start')!.addEventListener('click', () => {
  void measure().then((rows) => {
    document.querySelector('#result')!.textContent = JSON.stringify(rows, null, 1);
  });
});
