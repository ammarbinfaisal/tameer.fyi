import * as THREE from 'three'

// ---- build timeline (in "build seconds"; driven by scroll progress) -------
const W = 4.2 // typical footprint x
const D = 3.2 // typical footprint z
const BASE = 0.25 // foundation height
const T_FOUND = 1.0
const T_FLOOR = 1.2

// Floor programme: a double-height lobby, typical floors, then set-back penthouses.
const PLAN = [
  { type: 'lobby', h: 1.5, w: W + 0.3, d: D + 0.3, ox: 0, oz: 0 },
  ...Array.from({ length: 7 }, () => ({ type: 'typical', h: 1, w: W, d: D, ox: 0, oz: 0 })),
  ...Array.from({ length: 2 }, () => ({ type: 'pent', h: 1, w: W - 1.4, d: D - 0.6, ox: -0.7, oz: -0.3 })),
]
const FLOORS = PLAN.length
const ROOF_START = T_FOUND + FLOORS * T_FLOOR
const BUILD_END = ROOF_START + 2.2
const BUILD_BY = 0.86 // scroll progress at which the building is complete

const clamp01 = (x) => Math.min(1, Math.max(0, x))
const span = (t, a, b) => clamp01((t - a) / (b - a))
const easeOut = (x) => 1 - Math.pow(1 - x, 3)
const easeBack = (x) => {
  const c1 = 1.5
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
}

const C = {
  // mirrors the CSS tokens: warm masonry/brick vs cool glass (muted complementary)
  ink: 0x2a211b,
  concrete: 0xf8f5ef,
  wall: 0xe6ddcf, // sandstone
  slab: 0xebe3d6,
  glass: 0x93a9b5, // cool complement, recedes
  glassDark: 0x4d6170,
  terracotta: 0xa9532f, // lakhori brick spine
  wood: 0xb4874f, // warm highlight (brass-teak)
  green: 0x7d9667,
  greenDark: 0x5c7650,
  solar: 0x2c3c52,
  accent: 0xd0672e,
}

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o })

function edged(geo, material, edgeOpacity = 0.55) {
  const mesh = new THREE.Mesh(geo, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  if (edgeOpacity > 0) {
    const lines = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo, 30),
      new THREE.LineBasicMaterial({ color: C.ink, transparent: true, opacity: edgeOpacity })
    )
    mesh.add(lines)
    mesh.userData.lines = lines
  }
  mesh.userData.edgeOpacity = edgeOpacity
  return mesh
}

// geometry helpers — boxes anchored at their base so scale.y "grows" upward
const boxUp = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0)
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)

export function createScene(canvas, { onProgress } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200)

  scene.add(new THREE.HemisphereLight(0xfffaf2, 0xd9cfbf, 1.6))
  const sun = new THREE.DirectionalLight(0xfff8ee, 2.3)
  sun.position.set(8, 18, 7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 22, bottom: -14, far: 60 })
  sun.shadow.radius = 4
  sun.shadow.bias = -0.0005
  scene.add(sun)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ color: 0x20304a, opacity: 0.14 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)

  const grid = new THREE.GridHelper(28, 28, C.ink, C.ink)
  grid.material.transparent = true
  grid.material.opacity = 0.07
  grid.position.y = 0.001
  scene.add(grid)

  const site = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(
      [[-3.8, -3.2], [3.8, -3.2], [3.8, 3.4], [-3.8, 3.4], [-3.8, -3.2]].map(([x, z]) => new THREE.Vector3(x, 0.002, z))
    ),
    new THREE.LineDashedMaterial({ color: C.accent, dashSize: 0.25, gapSize: 0.18 })
  )
  site.computeLineDistances()
  scene.add(site)

  const building = new THREE.Group()
  scene.add(building)

  // ---- animated parts registry -------------------------------------------
  // kind: grow (scale.y) | fade (scale.y + opacity) | drop (fall in + opacity)
  //       pop (uniform springy scale) | slide (slide out from offset + scale)
  const parts = []
  function part(parent, obj, kind, a, b, extra = {}) {
    parent.add(obj)
    const p = { obj, kind, a, b, base: obj.position.clone(), ...extra }
    if (kind === 'fade' || kind === 'drop') {
      obj.material = obj.material.clone()
      obj.material.transparent = true
      p.baseOpacity = extra.baseOpacity ?? 1
    }
    parts.push(p)
    return obj
  }
  function animate(p, t) {
    const k = span(t, p.a, p.b)
    const o = p.obj
    o.visible = k > 0.001
    if (!o.visible) return
    const e = easeOut(k)
    switch (p.kind) {
      case 'grow':
        o.scale.y = Math.max(e, 0.001)
        break
      case 'fade':
        o.scale.y = Math.max(e, 0.001)
        o.material.opacity = e * p.baseOpacity
        if (o.userData.lines) o.userData.lines.material.opacity = e * o.userData.edgeOpacity
        break
      case 'drop':
        o.position.y = p.base.y + (1 - easeBack(k)) * 2.2
        o.material.opacity = e
        if (o.userData.lines) o.userData.lines.material.opacity = e * o.userData.edgeOpacity
        break
      case 'pop':
        o.scale.setScalar(Math.max(easeBack(k), 0.001))
        break
      case 'slide': {
        const r = 1 - e
        o.position.set(p.base.x + p.off.x * r, p.base.y + p.off.y * r, p.base.z + p.off.z * r)
        o.scale.setScalar(Math.max(0.3 + 0.7 * e, 0.001))
        break
      }
    }
  }

  // ---- foundation ----------------------------------------------------------
  part(building, edged(boxUp(W + 0.9, BASE, D + 0.9), mat(C.slab)), 'drop', 0, T_FOUND * 0.8)

  // ---- shared materials ----------------------------------------------------
  const M = {
    concrete: mat(C.concrete, { roughness: 0.9 }),
    wall: mat(C.wall, { roughness: 0.95 }),
    glass: mat(C.glass, { roughness: 0.1, metalness: 0.35 }),
    glassDark: mat(C.glassDark, { roughness: 0.1, metalness: 0.5 }),
    rail: mat(0xcfe0e6, { roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35 }),
    terracotta: mat(C.terracotta, { roughness: 0.8 }),
    wood: mat(C.wood, { roughness: 0.7 }),
    green: mat(C.green, { roughness: 1, flatShading: true }),
    greenDark: mat(C.greenDark, { roughness: 1, flatShading: true }),
    solar: mat(C.solar, { roughness: 0.3, metalness: 0.6 }),
    accent: mat(C.accent, { roughness: 0.6 }),
    trunk: mat(0x8a6e55),
  }

  const bush = (r = 0.16, dark = false) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), dark ? M.greenDark : M.green)
    m.castShadow = true
    return m
  }

  function balcony(width, depth, withPlant) {
    const g = new THREE.Group()
    g.add(edged(boxUp(width, 0.08, depth), M.concrete, 0.5))
    const front = edged(boxUp(width, 0.38, 0.03), M.rail, 0.4)
    front.position.set(0, 0.08, depth / 2 - 0.015)
    front.castShadow = false
    g.add(front)
    for (const s of [-1, 1]) {
      const side = edged(boxUp(0.03, 0.38, depth), M.rail, 0.4)
      side.position.set((s * (width - 0.03)) / 2, 0.08, 0)
      side.castShadow = false
      g.add(side)
    }
    const cap = edged(boxUp(width, 0.03, 0.05), M.wood, 0.4)
    cap.position.set(0, 0.46, depth / 2 - 0.015)
    g.add(cap)
    if (withPlant) {
      const b = bush(0.17)
      b.position.set(width / 2 - 0.22, 0.24, 0)
      g.add(b)
      const pot = edged(boxUp(0.26, 0.14, 0.26), M.wall, 0.4)
      pot.position.set(width / 2 - 0.22, 0.08, 0)
      g.add(pot)
    }
    return g
  }

  function perimeter(w, d, nx, nz) {
    const pts = []
    for (let ix = 0; ix < nx; ix++)
      for (let iz = 0; iz < nz; iz++)
        if (ix === 0 || ix === nx - 1 || iz === 0 || iz === nz - 1)
          pts.push([-w / 2 + 0.15 + ix * ((w - 0.3) / (nx - 1)), -d / 2 + 0.15 + iz * ((d - 0.3) / (nz - 1))])
    return pts
  }

  // ---- floors --------------------------------------------------------------
  const floorTops = []
  let y = BASE
  PLAN.forEach((f, i) => {
    const g = new THREE.Group()
    g.position.set(f.ox, y, f.oz)
    building.add(g)
    const s = T_FOUND + i * T_FLOOR
    const { w, d, h } = f
    const ih = h - 0.14 // infill height

    // columns
    const lobby = f.type === 'lobby'
    perimeter(w, d, lobby ? 5 : 4, 3).forEach(([x, z], k) => {
      const geo = lobby
        ? new THREE.CylinderGeometry(0.1, 0.1, h, 14).translate(0, h / 2, 0)
        : boxUp(0.14, h, 0.14)
      const c = edged(geo, M.concrete, lobby ? 0.25 : 0.35)
      c.position.set(x, 0, z)
      part(g, c, 'grow', s + k * 0.012, s + 0.45 + k * 0.012)
    })

    // slab
    const slab = edged(box(w + 0.2, lobby ? 0.2 : 0.12, d + 0.2), M.concrete)
    slab.position.y = h
    part(g, slab, 'drop', s + 0.35, s + 0.85)

    const t0 = s + 0.75
    const glazing = (geo, x, z, m = M.glass, k = 0) => {
      const p = edged(geo, m, 0.22)
      p.castShadow = false
      p.position.set(x, 0.06, z)
      part(g, p, 'fade', t0 + k * 0.05, t0 + 0.5 + k * 0.05, { baseOpacity: m === M.glassDark ? 0.8 : 0.55 })
    }

    if (lobby) {
      // dark double-height glazing set back behind the columns + entrance canopy
      glazing(boxUp(w - 0.5, ih, 0.04), 0, d / 2 - 0.3, M.glassDark, 0)
      glazing(boxUp(w - 0.5, ih, 0.04), 0, -d / 2 + 0.3, M.glassDark, 1)
      glazing(boxUp(0.04, ih, d - 0.6), w / 2 - 0.3, 0, M.glassDark, 2)
      glazing(boxUp(0.04, ih, d - 0.6), -w / 2 + 0.3, 0, M.glassDark, 3)
      const canopy = edged(box(1.9, 0.07, 1.1), M.accent, 0.5)
      canopy.position.set(0.3, 1.05, d / 2 + 0.45)
      part(g, canopy, 'slide', s + 1.0, s + 1.4, { off: new THREE.Vector3(0, 0, -0.9) })
      for (const x of [-0.5, 1.1]) {
        const post = edged(boxUp(0.05, 1.05, 0.05), M.concrete, 0.4)
        post.position.set(x, 0, d / 2 + 0.9)
        part(g, post, 'grow', s + 1.25, s + 1.5)
      }
    } else if (f.type === 'typical') {
      const spineW = 1.0
      // terracotta vertical spine on the front-right corner
      const spine = edged(boxUp(spineW, h - 0.12, 0.18), M.terracotta, 0.45)
      spine.position.set(w / 2 - spineW / 2, 0.06, d / 2 + 0.02)
      part(g, spine, 'grow', t0, t0 + 0.4)
      // front glass (left of spine), back glass, right glass
      glazing(boxUp(w - spineW - 0.2, ih, 0.04), -spineW / 2, d / 2 - 0.12, M.glass, 0)
      glazing(boxUp(w - 0.2, ih, 0.04), 0, -d / 2 + 0.12, M.glass, 1)
      glazing(boxUp(0.04, ih, d - 0.2), w / 2 - 0.12, 0, M.glass, 2)
      // solid core wall on the left with a slot window
      const wall = edged(boxUp(0.12, h - 0.12, d), M.wall, 0.4)
      wall.position.set(-w / 2 + 0.06, 0.06, 0)
      part(g, wall, 'grow', t0 + 0.1, t0 + 0.5)
      const slot = edged(boxUp(0.02, ih - 0.2, 0.22), M.glassDark, 0.3)
      slot.position.set(-w / 2 - 0.005, 0.16, 0.6 - (i % 2) * 1.2)
      part(g, slot, 'grow', t0 + 0.3, t0 + 0.6)

      // staggered front balconies, alternating side balconies
      const left = i % 2 === 1
      const bw = 1.5
      const fb = balcony(bw, 0.7, i % 3 === 1)
      fb.position.set(left ? -1.25 : 0.05, 0.06, d / 2 + 0.35)
      part(g, fb, 'slide', s + 0.95, s + 1.35, { off: new THREE.Vector3(0, 0, -0.7) })
      if (i % 2 === 0) {
        const sb = balcony(1.3, 0.6, i % 4 === 0)
        sb.rotation.y = Math.PI / 2
        sb.position.set(w / 2 + 0.3, 0.06, -0.55)
        part(g, sb, 'slide', s + 1.05, s + 1.45, { off: new THREE.Vector3(-0.6, 0, 0) })
      }
    } else {
      // penthouse: full glazing with timber fins
      glazing(boxUp(w - 0.2, ih, 0.04), 0, d / 2 - 0.12, M.glass, 0)
      glazing(boxUp(w - 0.2, ih, 0.04), 0, -d / 2 + 0.12, M.glass, 1)
      glazing(boxUp(0.04, ih, d - 0.2), w / 2 - 0.12, 0, M.glass, 2)
      glazing(boxUp(0.04, ih, d - 0.2), -w / 2 + 0.12, 0, M.glass, 3)
      const fins = Math.round(w / 0.32)
      for (let k = 1; k < fins; k++) {
        const fin = edged(boxUp(0.04, ih + 0.04, 0.16), M.wood, 0.3)
        fin.position.set(-w / 2 + (k * w) / fins, 0.06, d / 2 + 0.03)
        part(g, fin, 'grow', t0 + 0.2 + k * 0.025, t0 + 0.5 + k * 0.025)
      }
      for (let k = 1; k < 6; k++) {
        const fin = edged(boxUp(0.16, ih + 0.04, 0.04), M.wood, 0.3)
        fin.position.set(w / 2 + 0.03, 0.06, -d / 2 + (k * d) / 6)
        part(g, fin, 'grow', t0 + 0.3 + k * 0.025, t0 + 0.6 + k * 0.025)
      }

      if (i === FLOORS - 2) {
        // roof terrace on the typical slab below: railings, planters, pergola
        const tg = new THREE.Group()
        tg.position.set(-f.ox, 0.06, -f.oz) // back to building axes
        g.add(tg)
        const railF = edged(boxUp(W + 0.2, 0.42, 0.03), M.rail, 0.35)
        railF.position.set(0, 0, D / 2 + 0.08)
        railF.castShadow = false
        part(tg, railF, 'grow', s + 0.5, s + 0.8)
        const railR = edged(boxUp(0.03, 0.42, D + 0.2), M.rail, 0.35)
        railR.position.set(W / 2 + 0.08, 0, 0)
        railR.castShadow = false
        part(tg, railR, 'grow', s + 0.55, s + 0.85)
        ;[[1.85, 1.3], [1.85, -1.2], [-0.9, 1.45], [0.4, 1.45], [1.85, 0.05]].forEach(([x, z], k) => {
          const b = bush(0.2, k % 2 === 1)
          b.position.set(x, 0.2, z)
          part(tg, b, 'pop', s + 1.1 + k * 0.06, s + 1.4 + k * 0.06)
        })
        const pergola = new THREE.Group()
        pergola.position.set(1.4, 0, -0.2)
        for (const [x, z] of [[-0.5, -1.2], [0.5, -1.2], [-0.5, 0.9], [0.5, 0.9]]) {
          const post = edged(boxUp(0.06, 0.9, 0.06), M.wood, 0.4)
          post.position.set(x, 0, z)
          pergola.add(post)
        }
        for (let k = 0; k < 7; k++) {
          const slat = edged(box(1.2, 0.05, 0.06), M.wood, 0.4)
          slat.position.set(0, 0.92, -1.2 + k * 0.35)
          pergola.add(slat)
        }
        for (const x of [-0.5, 0.5]) {
          const beam = edged(box(0.06, 0.07, 2.3), M.wood, 0.4)
          beam.position.set(x, 0.86, -0.15)
          pergola.add(beam)
        }
        part(tg, pergola, 'grow', s + 0.9, s + 1.3)
      }
    }

    y += h
    floorTops.push(y)
  })

  // ---- roof ------------------------------------------------------------------
  const top = PLAN[FLOORS - 1]
  const roof = new THREE.Group()
  roof.position.set(top.ox, y + 0.1, top.oz)
  building.add(roof)
  const parapet = edged(boxUp(top.w + 0.2, 0.3, top.d + 0.2), M.concrete)
  part(roof, parapet, 'grow', ROOF_START, ROOF_START + 0.4)
  const band = new THREE.Mesh(boxUp(top.w + 0.24, 0.06, top.d + 0.24), M.accent)
  band.position.y = 0.3
  part(roof, band, 'grow', ROOF_START + 0.3, ROOF_START + 0.6)
  const tank = edged(boxUp(0.8, 0.55, 0.6), M.wall, 0.5)
  tank.position.set(-0.6, 0, -0.5)
  part(roof, tank, 'grow', ROOF_START + 0.4, ROOF_START + 0.8)
  for (let k = 0; k < 2; k++) {
    const panel = edged(box(0.9, 0.04, 0.55), M.solar, 0.5)
    panel.rotation.x = -0.45
    panel.position.set(0.55, 0.32, -0.55 + k * 0.75)
    part(roof, panel, 'pop', ROOF_START + 0.6 + k * 0.1, ROOF_START + 0.95 + k * 0.1)
  }

  // ---- landscaping (appears at handover) ------------------------------------
  const land = new THREE.Group()
  scene.add(land)
  const path = new THREE.Mesh(box(1.1, 0.03, 1.6), mat(0xdfd5c4))
  path.position.set(0.3, 0.015, D / 2 + 1.75)
  path.receiveShadow = true
  part(land, path, 'pop', ROOF_START + 0.9, ROOF_START + 1.2)
  ;[[-3.1, 3.0], [-1.6, 3.1], [2.2, 3.0], [3.3, 2.2], [3.4, 0.4], [3.3, -1.6], [1.8, -2.8], [-3.3, 1.2]].forEach(([x, z], k) => {
    const tree = new THREE.Group()
    tree.position.set(x, 0, z)
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.6, 6).translate(0, 0.3, 0), M.trunk)
    trunk.castShadow = true
    tree.add(trunk)
    const s = 0.75 + ((k * 37) % 10) / 20
    const crown = bush(0.42 * s, k % 3 === 0)
    crown.position.y = 0.6 + 0.3 * s
    tree.add(crown)
    if (k % 2 === 0) {
      const crown2 = bush(0.28 * s, k % 3 !== 0)
      crown2.position.set(0.15, 0.95 + 0.4 * s, 0.05)
      tree.add(crown2)
    }
    tree.rotation.y = k
    part(land, tree, 'pop', ROOF_START + 1.0 + k * 0.1, ROOF_START + 1.5 + k * 0.1)
  })

  // ---- tower crane ----------------------------------------------------------
  const crane = new THREE.Group()
  crane.position.set(-W / 2 - 1.7, 0, -D / 2 - 1.0)
  scene.add(crane)
  const craneMat = M.accent
  const mastH = y + 2.6

  crane.add(edged(boxUp(0.32, mastH, 0.32), craneMat, 0.6))
  const lattice = []
  for (let ly = 0.4; ly < mastH; ly += 0.4) {
    lattice.push(new THREE.Vector3(-0.17, ly - 0.4, 0.17), new THREE.Vector3(0.17, ly, 0.17))
    lattice.push(new THREE.Vector3(0.17, ly - 0.4, -0.17), new THREE.Vector3(-0.17, ly, -0.17))
  }
  crane.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(lattice),
      new THREE.LineBasicMaterial({ color: C.ink, transparent: true, opacity: 0.35 })
    )
  )

  const slew = new THREE.Group()
  slew.position.y = mastH
  crane.add(slew)
  const jibLen = 7.4
  const jib = edged(box(jibLen, 0.22, 0.22), craneMat, 0.6)
  jib.position.x = jibLen / 2 - 0.4
  slew.add(jib)
  const counter = edged(box(2, 0.22, 0.22), craneMat, 0.6)
  counter.position.x = -1.4
  slew.add(counter)
  const weight = edged(box(0.6, 0.45, 0.4), mat(0x7d7f86), 0.6)
  weight.position.set(-2.1, -0.3, 0)
  slew.add(weight)
  const cab = edged(box(0.4, 0.35, 0.4), craneMat, 0.6)
  cab.position.set(0.1, -0.3, 0.3)
  slew.add(cab)
  const apex = edged(box(0.16, 1.2, 0.16), craneMat, 0.6)
  apex.position.y = 0.7
  slew.add(apex)
  slew.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 1.3, 0), new THREE.Vector3(jibLen - 1, 0.1, 0),
        new THREE.Vector3(0, 1.3, 0), new THREE.Vector3(-2.3, 0.1, 0),
      ]),
      new THREE.LineBasicMaterial({ color: C.ink, transparent: true, opacity: 0.6 })
    )
  )
  const trolley = new THREE.Group()
  trolley.position.x = 3.6
  slew.add(trolley)
  const cableGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)])
  trolley.add(new THREE.Line(cableGeo, new THREE.LineBasicMaterial({ color: C.ink })))
  const hook = edged(box(0.5, 0.08, 0.5), M.concrete, 0.7)
  hook.position.y = -1
  trolley.add(hook)

  // ---- state / camera ---------------------------------------------------------
  const target = new THREE.Vector3()
  let pointerX = 0
  let pointerY = 0
  const onPointer = (e) => {
    pointerX = (e.clientX / window.innerWidth) * 2 - 1
    pointerY = (e.clientY / window.innerHeight) * 2 - 1
  }
  window.addEventListener('pointermove', onPointer, { passive: true })

  let goal = 0
  let shown = 0
  let lastFloor = -1
  let lastPhase = ''

  function update(time) {
    const t = clamp01(shown / BUILD_BY) * BUILD_END
    for (const p of parts) animate(p, t)

    let built = 0
    for (let i = 0; i < FLOORS; i++) if (t >= T_FOUND + i * T_FLOOR + 0.85) built++

    // crane tracks the floor being raised
    const activeIdx = Math.min(FLOORS - 1, Math.max(0, Math.floor((t - T_FOUND) / T_FLOOR)))
    const local = span(t, T_FOUND + activeIdx * T_FLOOR, T_FOUND + (activeIdx + 1) * T_FLOOR)
    const done = t >= ROOF_START
    const swing = done
      ? 1.0 + Math.sin(time * 0.3) * 0.08
      : 0.6 + Math.sin(local * Math.PI) * 0.35 + Math.sin(time * 0.6) * 0.03
    slew.rotation.y += (-swing - slew.rotation.y) * 0.08
    trolley.position.x += ((done ? 2.2 : 3.6) - trolley.position.x) * 0.06
    const floorTop = floorTops[activeIdx] + 0.8
    const hookGoal = done ? -1.2 : -(mastH - floorTop) * (0.3 + 0.7 * (1 - local))
    hook.position.y += (Math.min(-0.6, hookGoal) - hook.position.y) * 0.1
    const pos = cableGeo.attributes.position
    pos.setY(1, hook.position.y)
    pos.needsUpdate = true

    const phase = done ? 'complete' : t < T_FOUND ? 'foundation' : 'structure'
    if (built !== lastFloor || phase !== lastPhase) {
      lastFloor = built
      lastPhase = phase
      onProgress?.({ floor: built, total: FLOORS, phase })
    }

    const ang = 0.55 + shown * 1.5 + Math.sin(time * 0.15) * 0.05 + pointerX * 0.15
    const r = 38 - shown * 2.5
    camera.position.set(Math.sin(ang) * r, 8.5 + shown * 4.5 - pointerY * 1.2, Math.cos(ang) * r)
    target.set(0, 5.6 + shown * 1.4, 0)
    camera.lookAt(target)
  }

  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const narrow = w / h < 0.9
    camera.fov = narrow ? 62 : 32
    if (narrow) camera.setViewOffset(w, h, 0, h * 0.24, w, h)
    else camera.setViewOffset(w, h, -w * 0.22, 0, w, h)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  resize()

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const clock = new THREE.Clock()
  let raf = 0
  let visible = true
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
  io.observe(canvas)

  function loop() {
    raf = requestAnimationFrame(loop)
    if (!visible) return
    shown = reduced ? goal : shown + (goal - shown) * 0.09
    update(reduced ? 0 : clock.getElapsedTime())
    renderer.render(scene, camera)
  }
  loop()

  return {
    setProgress(p) {
      goal = clamp01(p)
    },
    destroy() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('pointermove', onPointer)
      renderer.dispose()
      scene.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose?.()
      })
    },
  }
}
