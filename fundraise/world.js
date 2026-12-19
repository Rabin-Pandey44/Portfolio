// The 3D scene: a tree on a stone platform, drawn from a "look" and a list of gifts.
import * as THREE from "three";

const COLORS = { teal: 0x2848df, deep: 0x191917, coral: 0xffcb44, rust: 0xc73a22, mint: 0xefebde, sky: 0x8fa6ff, white: 0xffffff, brown: 0x7a4632, stone: 0xd9d6cb };
const SCENES = {
  winter: { ground: 0xffffff, hill: 0x8d99b8, wall: 0xc73a22, roof: 0x2848df, snow: true, fall: 0xffffff },
  midnight: { ground: 0xe4e8ff, hill: 0x5c68a8, wall: 0x4a3f9c, roof: 0x1b2360, snow: true, fall: 0xffffff },
  gorkha: { ground: 0x93bb74, hill: 0x6f93a8, wall: 0xb8522f, roof: 0x4a3428, snow: false, fall: 0xff9d2e },
  candy: { ground: 0xffdce8, hill: 0xf59dbd, wall: 0xa86a43, roof: 0xe0547f, snow: true, fall: 0xff8fb5 },
};
const LEAVES = { green: [0x1c6147, 0x379872], sage: [0x5d7a66, 0x93b59b], teal: [0x1d6670, 0x46a3ab], blue: [0x22339c, 0x5570f0], lavender: [0x7567ad, 0xb3a6e6], plum: [0x4b2556, 0x8c4f9a], rose: [0xb0476b, 0xf08fae], red: [0x8f1f1f, 0xd8473a], gold: [0xa8741a, 0xf0bd4a], ice: [0x7fb0cf, 0xd3ecf8], white: [0xd0d7e4, 0xffffff], black: [0x1d1f26, 0x4a4e5c] };
const LIGHTS = { warm: [0xffc44d, 0xffc44d], party: [0xff4d3d, 0x46d17a, 0x4da8ff, 0xffc93d], blue: [0x5f9bff, 0xe6f0ff], off: [] };
const PAPERS = { blue: "#2848df", red: "#c73a22", gold: "#ffcb44", green: "#227052", pink: "#f08fae", white: "#f7f3e8", plum: "#6d3a7c" };
const BAUBLES = { glass: [0x2848df, 0xffcb44, 0xc73a22, 0xefebde], gold: [0xffcb44, 0xe0a52c, 0xfff0c4], candy: [0xf08fae, 0xffffff, 0x8fd8e8, 0xffd36b], none: [] };
const BOXES = ["box", "tall", "round"];
const MOST = 60; // gifts drawn in 3D; the rest are still in the list on the page

export function createWorld({ canvas, view, title, tray, tag, onGift }) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const world = new THREE.Group();
  scene.add(world);

  const materials = new Map();
  const paint = (color, options = {}) => {
    const key = color + JSON.stringify(options);
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true, ...options }));
    return materials.get(key);
  };
  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material.isMaterial ? material : paint(material));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const ball = (r, detail = 2) => new THREE.IcosahedronGeometry(r, detail);
  const tube = (points, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 20, r, 8);
  const group = (parent, x = 0, y = 0, z = 0, turn = 0) => {
    const item = new THREE.Group();
    item.position.set(x, y, z);
    item.rotation.y = turn;
    parent.add(item);
    return item;
  };

  // Lights
  const sky = new THREE.HemisphereLight(0xffffff, 0xb9d6cc, 2);
  const sun = new THREE.DirectionalLight(0xfff1e6, 3);
  sun.position.set(6, 10, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 7, bottom: -5, near: 1, far: 28 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  const glow = new THREE.PointLight(0xffa070, 0, 9, 1.6);
  glow.position.set(0.6, 2.6, 1.8);
  scene.add(sky, sun, glow);

  // Stone platform
  add(world, new THREE.CylinderGeometry(4.2, 4.35, 0.55, 64), COLORS.stone, 0, -0.29, 0);
  const soil = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  add(world, new THREE.CylinderGeometry(3.85, 3.85, 0.06, 64), soil, 0, 0, 0);
  const ring = (count, radius, y, w, h, d) => {
    const stones = new THREE.InstancedMesh(box(w, h, d), paint(COLORS.white), count);
    const place = new THREE.Object3D();
    const shade = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      place.position.set(Math.sin(angle) * radius, y + ((i * 7) % 3) * 0.012, Math.cos(angle) * radius);
      place.rotation.y = angle;
      place.updateMatrix();
      stones.setMatrixAt(i, place.matrix);
      stones.setColorAt(i, shade.set([0xe9ece6, 0xd2d8d1, 0xc3cbc4, 0xdfe3dc][(i * 5) % 4]));
    }
    stones.castShadow = true;
    stones.receiveShadow = true;
    world.add(stones);
  };
  ring(44, 4.08, -0.06, 0.55, 0.26, 0.42);
  ring(44, 4.2, -0.36, 0.56, 0.3, 0.42);
  add(world, new THREE.CylinderGeometry(1.35, 1.4, 0.5, 40), COLORS.stone, 0, 0.25, 0);
  ring(17, 1.32, 0.3, 0.46, 0.46, 0.3);

  const clear = (parent) => {
    parent.traverse((item) => item.geometry?.dispose());
    parent.clear();
  };
  const outline = (points) => new THREE.ExtrudeGeometry(points, { depth: 0.14, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -0.07);
  const starShape = () => {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i += 1) {
      const radius = i % 2 ? 0.17 : 0.4;
      const angle = (i / 10) * Math.PI * 2;
      shape[i ? "lineTo" : "moveTo"](Math.sin(angle) * radius, Math.cos(angle) * radius);
    }
    return shape;
  };
  const heartShape = () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.36);
    shape.bezierCurveTo(-0.14, -0.2, -0.4, -0.06, -0.4, 0.14);
    shape.bezierCurveTo(-0.4, 0.38, -0.08, 0.4, 0, 0.18);
    shape.bezierCurveTo(0.08, 0.4, 0.4, 0.38, 0.4, 0.14);
    shape.bezierCurveTo(0.4, -0.06, 0.14, -0.2, 0, -0.36);
    return shape;
  };
  // Each shape is about 0.8 wide and centred, in a main and a second colour
  const tieBow = (item, trim, y, size = 1) => [0.7, -0.7].forEach((tilt) => {
    const loop = add(item, new THREE.TorusGeometry(0.1 * size, 0.03 * size, 8, 16), trim, -Math.sign(tilt) * 0.09 * size, y, 0);
    loop.rotation.z = tilt;
    loop.scale.x = 0.7;
  });
  const boxOf = (item, main, trim, w, h) => {
    add(item, box(w, h, w), main, 0, h / 2, 0);
    add(item, box(w + 0.08, 0.12, w + 0.08), main, 0, h + 0.04, 0);
    add(item, box(0.13, h + 0.12, w + 0.1), trim, 0, (h + 0.12) / 2, 0);
    add(item, box(w + 0.1, h + 0.12, 0.13), trim, 0, (h + 0.12) / 2, 0);
    tieBow(item, trim, h + 0.18);
  };
  const shapes = {
    moon(item, main) {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, 0.4, 0.9, Math.PI * 2 - 0.9, false);
      shape.absarc(0.2, 0, 0.32, Math.PI * 2 - 1.35, 1.35, true);
      add(item, outline(shape), main);
    },
    tall(item, main, trim) { boxOf(item, main, trim, 0.42, 0.78); },
    round(item, main, trim) {
      add(item, new THREE.CylinderGeometry(0.33, 0.33, 0.4, 32), main, 0, 0.2, 0);
      add(item, new THREE.CylinderGeometry(0.37, 0.37, 0.12, 32), main, 0, 0.43, 0);
      add(item, box(0.12, 0.505, 0.75), trim, 0, 0.253, 0);
      add(item, box(0.75, 0.505, 0.12), trim, 0, 0.253, 0);
      tieBow(item, trim, 0.57);
    },
    star(item, main) { add(item, outline(starShape()), main); },
    heart(item, main) { add(item, outline(heartShape()), main); },
    paw(item, main) {
      add(item, ball(0.24, 2), main, 0, -0.12, 0).scale.set(1.1, 0.9, 0.6);
      [[-0.3, 0.1], [-0.11, 0.27], [0.11, 0.27], [0.3, 0.1]].forEach(([x, y]) => add(item, ball(0.105, 2), main, x, y, 0).scale.z = 0.7);
    },
    flower(item, main, trim) {
      for (let i = 0; i < 6; i += 1) add(item, ball(0.17, 2), main, Math.sin(i * Math.PI / 3) * 0.24, Math.cos(i * Math.PI / 3) * 0.24, 0).scale.z = 0.5;
      add(item, ball(0.14, 2), trim, 0, 0, 0.07);
    },
    kite(item, main, trim) {
      add(item, outline(new THREE.Shape([new THREE.Vector2(0, 0.42), new THREE.Vector2(0.32, 0.06), new THREE.Vector2(0, -0.36), new THREE.Vector2(-0.32, 0.06)])), main).scale.z = 0.4;
      add(item, box(0.03, 0.76, 0.1), trim, 0, 0.03, 0);
      add(item, box(0.6, 0.03, 0.1), trim, 0, 0.06, 0);
      add(item, tube([[0, -0.36, 0], [0.08, -0.5, 0], [-0.04, -0.66, 0]], 0.02), trim);
    },
    box(item, main, trim) { boxOf(item, main, trim, 0.6, 0.44); },
  };

  /* ---------- Tree and surroundings, rebuilt when the look changes ---------- */

  let look = {};
  let bulbs = [];
  let flags = [];
  const tree = group(world, 0, 0.45, 0);
  const setting = group(world);
  const topper = group(world, 0, 5.8, 0);
  const lit = new THREE.MeshStandardMaterial({ color: 0xffc9b0, emissive: 0xff8b5a, emissiveIntensity: 0.15 });

  // How far the leaves reach at a given height, so things can hang on them
  const reach = (y) => (look.tree === "peepal" ? 2 * Math.sqrt(Math.max(0.06, 1 - ((y - 3.5) / 1.5) ** 2)) : 2.15 * (1 - (y - 0.7) / 4.9));
  const span = () => (look.tree === "peepal" ? [2.5, 2.2] : [0.95, 3.8]); // lowest point and height

  function growTree() {
    clear(tree);
    bulbs.forEach((light) => light.dispose());
    const [from, to] = LEAVES[look.color].map((color) => new THREE.Color(color));
    const leaf = (k) => from.clone().lerp(to, k).getHex();
    if (look.tree === "peepal") {
    const bark = paint(COLORS.brown);
    add(tree, new THREE.CylinderGeometry(0.26, 0.55, 0.9, 9), bark, 0, 0.4, 0);
    add(tree, tube([[0, 0.5, 0], [0.12, 1.3, 0], [-0.05, 2.1, 0.05], [0.05, 3, 0]], 0.25), bark);
    [[[0, 1.6, 0], [0.8, 2.1, 0.3], [1.5, 2.6, 0.5]], [[0, 1.8, 0], [-0.8, 2.2, 0.3], [-1.5, 2.7, 0.3]], [[0, 2, 0], [0.2, 2.4, -0.8], [0.3, 2.8, -1.3]], [[0, 1.8, 0], [0.1, 2.1, 0.8], [0, 2.6, 1.3]]].forEach((points) => add(tree, tube(points, 0.12), bark));
      [[0, 3.9, 0, 1.25, 0.6], [1.35, 3.1, 0.35, 0.95, 0.15], [-1.4, 3.2, 0.25, 1, 0.75], [0.2, 3.1, -1.25, 1, 0], [0.1, 3.05, 1.2, 0.85, 0.9], [0.85, 3.9, -0.5, 0.85, 0.5], [-0.8, 4, -0.5, 0.85, 0.3], [0.75, 3.75, 0.85, 0.7, 1]].forEach(([x, y, z, r, k]) => {
        const puff = add(tree, ball(r, 1), leaf(k), x, y, z);
        puff.rotation.set(x, y, z);
        puff.scale.y = 0.86;
      });
    } else {
      add(tree, new THREE.CylinderGeometry(0.3, 0.42, 1, 9), COLORS.brown, 0, 0.4, 0);
      [[1.45, 2.15, 1.5], [2.25, 1.8, 1.4], [3, 1.42, 1.3], [3.7, 1.05, 1.2], [4.4, 0.68, 1.2]].forEach(([y, r, h], i) => {
        add(tree, new THREE.ConeGeometry(r, h, 11), leaf(i / 4), 0, y, 0).rotation.y = i * 0.7;
        if (SCENES[look.scene].snow) add(tree, new THREE.ConeGeometry(r * 0.5, h * 0.46, 11), COLORS.white, 0, y + h * 0.285, 0).rotation.y = i * 0.7;
      });
    }
    const [low, high] = span();
    const colors = BAUBLES[look.baubles];
    for (let i = 0; colors.length && i < 20; i += 1) {
      const y = low + 0.1 + (i / 20) * high * 0.9;
      const angle = i * 2.4;
      add(tree, ball(0.1, 2), paint(colors[i % colors.length], { flatShading: false, roughness: 0.18, metalness: look.baubles === "gold" ? 0.35 : 0 }), Math.sin(angle) * reach(y), y, Math.cos(angle) * reach(y));
    }
    // Strands of lights that take turns
    const strands = LIGHTS[look.lights];
    const each = 96 / Math.max(strands.length, 1);
    bulbs = strands.map((color, strand) => {
      const light = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1 });
      const mesh = new THREE.InstancedMesh(ball(0.055, 1), light, each);
      const spot = new THREE.Object3D();
      for (let i = 0; i < each; i += 1) {
        const k = (i * strands.length + strand) / 96;
        const y = low + k * high;
        const angle = k * Math.PI * 11;
        spot.position.set(Math.sin(angle) * (reach(y) + 0.07), y, Math.cos(angle) * (reach(y) + 0.07));
        spot.updateMatrix();
        mesh.setMatrixAt(i, spot.matrix);
      }
      tree.add(mesh);
      return light;
    });
    clear(topper);
    topper.position.y = look.tree === "peepal" ? 5.65 : 5.85;
    const shine = ["heart", "flower"].includes(look.topper) ? paint(0xe8452f, { emissive: 0xc01f10, emissiveIntensity: 0.45 }) : paint(COLORS.coral, { emissive: 0xffa800, emissiveIntensity: 0.5 });
    if (look.topper !== "none") shapes[look.topper](topper, shine, paint(COLORS.coral));
  }

  function buildSetting() {
    const style = SCENES[look.scene];
    clear(setting);
    soil.color.set(style.ground);
    [[2.35, -1.9, 1.15, 2], [1.35, -2.8, 0.95, 1.5]].forEach(([x, z, r, h]) => {
      const tall = look.scene === "gorkha" ? h * 1.35 : h;
      add(setting, new THREE.ConeGeometry(r, tall, 6), style.hill, x, tall / 2, z);
      add(setting, new THREE.ConeGeometry(r * 0.62, tall * 0.6, 6), COLORS.white, x, tall * 0.715, z);
    });
    const house = group(setting, -2.35, 0, -1.25, 0.65);
    add(house, box(1.7, 0.62, 1.1), style.wall, 0, 0.34, 0);
    add(house, box(1.7, 0.6, 1.1), 0xf6efe6, 0, 0.95, 0);
    const roof = add(house, new THREE.CylinderGeometry(0.06, 1.28, 0.72, 4, 1), style.roof, 0, 1.6, 0);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.12, 1, 0.8);
    if (style.snow) {
      const snow = add(house, new THREE.CylinderGeometry(0.05, 0.92, 0.52, 4, 1), COLORS.white, 0, 1.74, 0);
      snow.rotation.y = Math.PI / 4;
      snow.scale.copy(roof.scale);
    }
    add(house, box(0.34, 0.5, 0.04), COLORS.brown, 0, 0.28, 0.56);
    [-0.5, 0, 0.5].forEach((x) => add(house, box(0.26, 0.28, 0.04), lit, x, 0.95, 0.56));
    [-0.55, 0.55].forEach((x) => add(house, box(0.24, 0.24, 0.04), lit, x, 0.36, 0.56));

    // Strings of flags from the tree to two poles
    flags = [];
    [[-3.3, 1.5], [3.35, 1.1]].forEach(([x, z], side) => {
      if (look.scene === "candy") for (let i = 0; i < 8; i += 1) add(setting, new THREE.CylinderGeometry(0.08, 0.08, 0.29, 10), i % 2 ? COLORS.white : 0xe0394f, x, 0.145 + i * 0.29, z);
      else add(setting, new THREE.CylinderGeometry(0.045, 0.055, 2.3, 8), COLORS.brown, x, 1.15, z);
      const start = new THREE.Vector3(side ? 0.7 : -0.7, 3.2, 0.6);
      const end = new THREE.Vector3(x, 2.25, z);
      const middle = start.clone().lerp(end, 0.5);
      middle.y -= 0.55;
      const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
      add(setting, new THREE.TubeGeometry(curve, 20, 0.012, 5), COLORS.white);
      for (let i = 1; i < 9; i += 1) {
        const point = curve.getPoint(0.2 + i * 0.088);
        const flag = group(setting, point.x, point.y, point.z, side ? 0.2 : -0.2);
        add(flag, new THREE.PlaneGeometry(0.22, 0.26), paint([COLORS.sky, COLORS.white, COLORS.coral, COLORS.mint, COLORS.rust][i % 5], { side: THREE.DoubleSide }), 0, -0.14, 0);
        flags.push(flag);
      }
    });
  }

  // Dog
  const dog = group(world, 0.95, 0.03, 2.75, 0.45);
  const smooth = { flatShading: false };
  const fur = paint(COLORS.white, smooth);
  const patch = paint(COLORS.brown, smooth);
  const dark = paint(0x0d2624, { flatShading: false, roughness: 0.3 });
  const body = add(dog, new THREE.CapsuleGeometry(0.25, 0.52, 6, 16), fur, 0, 0.55, 0);
  body.rotation.z = Math.PI / 2;
  add(dog, ball(0.235, 3), patch, 0.12, 0.62, 0.03).scale.set(1.05, 1, 1.05);
  [[-0.3, 0.13], [-0.3, -0.13], [0.3, 0.13], [0.3, -0.13]].forEach(([x, z]) => add(dog, new THREE.CapsuleGeometry(0.065, 0.28, 4, 10), fur, x, 0.22, z));
  const head = group(dog, -0.48, 0.88, 0);
  add(head, ball(0.25, 3), fur);
  add(head, new THREE.CapsuleGeometry(0.11, 0.14, 5, 12), fur, -0.22, -0.06, 0).rotation.z = Math.PI / 2;
  add(head, ball(0.05, 2), dark, -0.4, -0.02, 0);
  [0.12, -0.12].forEach((z) => {
    add(head, ball(0.034, 2), dark, -0.215, 0.07, z);
    const ear = add(head, ball(0.13, 2), patch, 0.06, 0.1, z * 1.95);
    ear.scale.set(0.75, 1.35, 0.4);
  });
  const hat = group(head, 0.03, 0.2, 0);
  hat.rotation.z = -0.25;
  add(hat, new THREE.CylinderGeometry(0.19, 0.19, 0.08, 16), fur);
  add(hat, new THREE.ConeGeometry(0.17, 0.36, 14), paint(COLORS.rust, smooth), 0, 0.2, 0);
  add(hat, ball(0.07, 2), fur, 0, 0.4, 0);
  const collar = add(dog, new THREE.TorusGeometry(0.17, 0.035, 8, 20), COLORS.coral, -0.36, 0.72, 0);
  collar.rotation.set(0, Math.PI / 2, 0.5);
  const tail = group(dog, 0.48, 0.68, 0);
  add(tail, new THREE.CapsuleGeometry(0.045, 0.3, 4, 8), fur, 0.08, 0.16, 0).rotation.z = -0.5;

  // Kite
  const kite = group(world, 3, 4.9, -0.6);
  const sail = new THREE.Shape([new THREE.Vector2(0, 0.55), new THREE.Vector2(0.4, 0), new THREE.Vector2(0, -0.55), new THREE.Vector2(-0.4, 0)]);
  add(kite, new THREE.ShapeGeometry(sail), paint(COLORS.coral, { side: THREE.DoubleSide }));
  add(kite, box(0.02, 1.1, 0.02), COLORS.deep);
  add(kite, box(0.8, 0.02, 0.02), COLORS.deep);
  add(kite, tube([[0, -0.55, 0], [0.1, -0.8, 0], [-0.05, -1.05, 0]], 0.02), COLORS.white);

  // Soft shadow under the platform
  const paper = document.createElement("canvas");
  paper.width = 128; paper.height = 128;
  const ink = paper.getContext("2d");
  const fade = ink.createRadialGradient(64, 64, 20, 64, 64, 64);
  fade.addColorStop(0, "rgba(25,25,40,.4)");
  fade.addColorStop(1, "rgba(25,25,40,0)");
  ink.fillStyle = fade;
  ink.fillRect(0, 0, 128, 128);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(paper), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.62;
  scene.add(floor);

  /* ---------- Gifts ---------- */

  const giftGroup = group(world);
  let items = [];
  let fresh = null; // the gift that is falling in or being chosen
  // Boxes stand on the ground, front first; more boxes go on top
  const ground = [];
  [3.2, 2.35].forEach((radius) => {
    for (let i = 0; i < 13; i += 1) {
      const angle = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (radius > 3 ? 0.28 : 0.36) - 0.2;
      const x = Math.sin(angle) * radius;
      const z = Math.cos(angle) * radius;
      if (Math.hypot(x - 0.95, z - 2.75) > 0.85 && Math.hypot(x + 2.35, z + 1.25) > 1.35) ground.push([x, z]);
    }
  });
  const front = [[0.05, 0.3], [-0.5, 0.12], [0.55, 0.16], [-0.35, 0.5], [0.4, 0.55], [0.1, 0.72], [-0.85, 0.32], [0.9, 0.36], [0, 0.04], [-0.1, 0.86]];

  // Wrapping paper, drawn once for each colour and pattern
  const papers = new Map();
  function wrapping({ wrap, paper, kind }) {
    const pattern = BOXES.includes(kind) || paper === "shiny" ? paper : "plain";
    const id = `${wrap} ${pattern}`;
    if (!papers.has(id)) {
      const look = { color: PAPERS[wrap], roughness: 0.45 };
      if (pattern === "shiny") Object.assign(look, { roughness: 0.16, metalness: 0.45 });
      if (pattern === "dots" || pattern === "stripes") {
        const sheet = document.createElement("canvas");
        sheet.width = 128; sheet.height = 128;
        const ink = sheet.getContext("2d");
        ink.fillStyle = PAPERS[wrap];
        ink.fillRect(0, 0, 128, 128);
        ink.fillStyle = ["gold", "white", "pink"].includes(wrap) ? "#c73a22" : "#fff7dc";
        if (pattern === "dots") [[32, 32], [96, 96]].forEach(([x, y]) => { ink.beginPath(); ink.arc(x, y, 15, 0, 7); ink.fill(); });
        else [10, 74].forEach((x) => ink.fillRect(x, 0, 22, 128));
        const map = new THREE.CanvasTexture(sheet);
        map.colorSpace = THREE.SRGBColorSpace;
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.repeat.set(2, 2);
        Object.assign(look, { color: 0xffffff, map });
      }
      papers.set(id, new THREE.MeshStandardMaterial(look));
    }
    return papers.get(id);
  }
  function build(item, gift) {
    const trim = paint(new THREE.Color(PAPERS[gift.ribbon]).getHex(), { flatShading: false, roughness: 0.4 });
    shapes[gift.kind](item, wrapping(gift), trim);
    if (!BOXES.includes(gift.kind)) tieBow(item, trim, 0.46, 0.9);
  }

  // The gift being wrapped, shown large on its own
  const table = group(world, 0, 0.5, 0);

  function place(gift, index) {
    const boxed = BOXES.includes(gift.kind);
    const before = items.filter((item) => item.userData.boxed === boxed).length;
    const item = group(giftGroup);
    if (boxed) {
      const [x, z] = ground[before % ground.length];
      item.position.set(x, 0.03 + Math.floor(before / ground.length) * 0.72, z);
      item.rotation.y = x * 0.35 + before;
    } else {
      const [low, high] = span();
      const [angle, k] = front[before] || [before * 2.4, (before * 0.37) % 0.9];
      const y = low + k * high;
      item.position.set(Math.sin(angle) * (reach(y) + 0.2), y + 0.45, Math.cos(angle) * (reach(y) + 0.2));
      item.rotation.y = angle;
      item.scale.setScalar(0.72);
    }
    build(item, gift);
    item.userData = { index, boxed, home: item.position.y, born: -1e6 };
    return item;
  }
  let current = [];
  function drawGifts() {
    clear(giftGroup);
    items = [];
    fresh = null;
    current.slice(0, MOST).forEach((gift, index) => items.push(place(gift, index)));
  }

  // Snow, or petals in Gorkha
  const flakes = new Float32Array(260 * 3);
  for (let i = 0; i < 260; i += 1) flakes.set([(Math.random() - 0.5) * 15, Math.random() * 9 - 0.5, (Math.random() - 0.5) * 11], i * 3);
  const snowfall = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(flakes, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.95 }));
  snowfall.frustumCulled = false;
  scene.add(snowfall);

  // Petals that fly when a gift lands or is given
  const petals = new THREE.InstancedMesh(new THREE.CircleGeometry(0.07, 6), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 90);
  const petalState = Array.from({ length: 90 }, (_, i) => {
    petals.setColorAt(i, new THREE.Color([0xffcb44, 0xffffff, 0x2848df, 0xc73a22][i % 4]));
    return { life: 0, p: new THREE.Vector3(), v: new THREE.Vector3() };
  });
  petals.frustumCulled = false;
  world.add(petals);
  function burst(position, count) {
    if (calm) return;
    petalState.filter((petal) => petal.life <= 0).slice(0, count).forEach((petal) => {
      petal.life = 1.4 + Math.random();
      petal.p.copy(position);
      petal.v.set((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3);
    });
  }

  function setTheme() {
    const night = view.dataset.night === "true";
    sky.intensity = night ? 0.85 : 2;
    sky.color.set(night ? 0xa9b6ff : 0xffffff);
    snowfall.material.color.set(look.scene === "winter" && !night ? 0xb9c3e6 : SCENES[look.scene]?.fall ?? 0xffffff);
    sun.intensity = night ? 0.9 : 3;
    sun.color.set(night ? 0xc3ccff : 0xfff1e6);
    glow.intensity = night && look.lights !== "off" ? 16 : 0;
    lit.emissiveIntensity = night ? 1.8 : 0.15;
  }
  new MutationObserver(setTheme).observe(view, { attributeFilter: ["data-night"] });

  function resize() {
    const { clientWidth: w, clientHeight: h } = view;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Fit the platform and tree between the title and the buttons, when they are shown.
    const top = title.offsetHeight ? title.offsetTop + title.offsetHeight : 8;
    const bottom = tray.offsetHeight ? tray.offsetTop : h - 8;
    const slope = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max((8 * h) / (slope * Math.max(bottom - top, 200)), (9.6 * h) / (slope * w));
    camera.position.set(0, 2.7 + distance * 0.2, distance * 0.98);
    camera.lookAt(0, 2.7, 0);
    camera.setViewOffset(w, h, 0, h / 2 - (top + bottom) / 2, w, h);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera); // resizing empties the canvas, so fill it again at once
  }
  const sizes = new ResizeObserver(resize);
  [view, title, tray].forEach((item) => sizes.observe(item));

  /* ---------- Touch and keyboard ---------- */

  let turn = 0, goal = 0, drag = null, hop = 0, gaze = 0;
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const aim = (event) => {
    const area = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - area.left) / area.width) * 2 - 1, 1 - ((event.clientY - area.top) / area.height) * 2);
  };
  const petDog = () => { hop = 1; burst(dog.position.clone().setY(1.3), 14); };
  canvas.addEventListener("pointerdown", (event) => { drag = { x: event.clientX, goal, moved: false }; canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener("pointermove", (event) => {
    aim(event);
    gaze = pointer.x;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) > 5) drag.moved = true;
    goal = drag.goal + dx * 0.008;
  });
  canvas.addEventListener("pointerup", (event) => {
    if (drag && !drag.moved) {
      aim(event);
      ray.setFromCamera(pointer, camera);
      let hit = ray.intersectObject(giftGroup, true)[0]?.object;
      while (hit && hit.userData.index === undefined) hit = hit.parent;
      if (hit) onGift(hit.userData.index);
      else if (dog.visible && ray.intersectObject(dog, true).length) petDog();
    }
    drag = null;
  });
  canvas.addEventListener("pointercancel", () => { drag = null; });
  canvas.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") goal -= 0.3;
    else if (event.key === "ArrowRight") goal += 0.3;
    else return;
    event.preventDefault();
  });

  /* ---------- Every frame ---------- */

  const dummy = new THREE.Object3D();
  const spot = new THREE.Vector3();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    const time = calm ? 0 : now / 1000;
    last = now;

    turn += (goal - turn) * Math.min(1, dt * 7);
    world.rotation.y = turn + Math.sin(time * 0.25) * 0.28;
    flags.forEach((flag, i) => { flag.rotation.x = Math.sin(time * 2.4 + i) * 0.35; });
    tail.rotation.x = Math.sin(time * 13) * 0.6;
    head.rotation.y += ((calm ? 0 : -gaze * 0.6) - head.rotation.y) * Math.min(1, dt * 5);
    head.rotation.z = Math.sin(time * 1.7) * 0.06;
    hop = Math.max(0, hop - dt * 1.6);
    dog.position.y = 0.03 + (calm ? 0 : Math.abs(Math.sin(hop * Math.PI * 2)) * 0.5);
    kite.position.y = 4.9 + Math.sin(time * 0.9) * 0.25;
    kite.rotation.z = -0.25 + Math.sin(time * 0.7) * 0.18;
    items.forEach((item, i) => { if (!item.userData.boxed) item.rotation.z = Math.sin(time * 1.3 + i) * 0.09; });

    table.rotation.y = calm ? 0.5 : 0.5 + time * 0.6;
    tag.hidden = !fresh;
    if (fresh) {
      // Falls in, then bounces to rest
      const age = calm ? 9 : (now - fresh.userData.born) / 1000;
      const height = age < 0.45 ? 3.2 * (1 - (age / 0.45) ** 2) : Math.abs(Math.sin((age - 0.45) * 7)) * 0.4 * Math.exp(-(age - 0.45) * 4.5);
      fresh.position.y = fresh.userData.home + height;
      if (age > 0.45 && !fresh.userData.landed) { fresh.userData.landed = true; burst(fresh.position, 16); }
      world.updateMatrixWorld();
      fresh.getWorldPosition(spot);
      spot.y += fresh.userData.boxed ? 1.05 : 0.6;
      spot.project(camera);
      tag.style.transform = `translate(${((spot.x + 1) / 2) * view.clientWidth}px, ${((1 - spot.y) / 2) * view.clientHeight}px) translate(-50%, -100%)`;
    }
    bulbs.forEach((light, i) => { light.emissiveIntensity = 1 + Math.sin(time * 2.6 + (i * Math.PI * 2) / bulbs.length) * 0.8; });
    topper.rotation.y = calm ? 0 : Math.sin(time * 0.7) * 0.9;
    if (!calm) {
      for (let i = 0; i < flakes.length; i += 3) {
        flakes[i] += Math.sin(time + i) * 0.004;
        flakes[i + 1] -= dt * (0.5 + (i % 7) * 0.07);
        if (flakes[i + 1] < -0.6) flakes[i + 1] = 8.5;
      }
      snowfall.geometry.attributes.position.needsUpdate = true;
    }
    petalState.forEach((petal, i) => {
      if (petal.life > 0) {
        petal.life -= dt;
        petal.v.y -= 5 * dt;
        petal.v.multiplyScalar(1 - dt * 0.9);
        petal.p.addScaledVector(petal.v, dt);
      }
      dummy.position.copy(petal.p);
      dummy.rotation.set(now / 300 + i, now / 400 + i, 0);
      dummy.scale.setScalar(Math.max(0, Math.min(1, petal.life * 2)));
      dummy.updateMatrix();
      petals.setMatrixAt(i, dummy.matrix);
    });
    petals.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
  }
  resize();
  // Only draw while the scene is on screen
  new IntersectionObserver(([entry]) => { renderer.setAnimationLoop(entry.isIntersecting ? frame : null); }).observe(view);

  return {
    setLook(next) {
      const changed = JSON.stringify(next) !== JSON.stringify(look);
      if (!changed) return;
      look = { ...next };
      growTree();
      buildSetting();
      dog.visible = look.friend === "dog" && !table.children.length;
      hat.visible = look.scene !== "gorkha";
      setTheme();
      drawGifts();
    },
    setGifts(list) { current = list; drawGifts(); },
    // Shows only this gift, large, while it is being wrapped; null brings the tree back
    wrap(gift) {
      clear(table);
      [tree, setting, topper, giftGroup, kite].forEach((item) => { item.visible = !gift; });
      dog.visible = !gift && look.friend === "dog";
      if (!gift) return;
      const item = group(table, 0, BOXES.includes(gift.kind) ? 0 : 1.9, 0);
      item.scale.setScalar(gift.kind === "tall" ? 4.2 : 4.8);
      build(item, gift);
    },
    // Shows one more gift falling in, replacing the last one shown this way
    drop(gift) {
      if (fresh) { clear(fresh); giftGroup.remove(fresh); items.pop(); }
      fresh = place(gift, undefined);
      fresh.userData.born = performance.now();
      items.push(fresh);
    },
    celebrate(index) {
      const item = items[index];
      burst(item ? item.position.clone().setY(item.position.y + 0.6) : new THREE.Vector3(0, 4, 2), 45);
      hop = 1;
    },
    // Draws the scene as it looks now into another canvas
    paintInto(context, x, y, width, height) {
      frame(performance.now());
      const scale = Math.max(width / canvas.width, height / canvas.height);
      const w = width / scale, h = height / scale;
      context.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h, x, y, width, height);
    },
  };
}
