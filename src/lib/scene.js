import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

// The model is authored in Blender (blender/build_tower.py) and exported to /models/tower.glb.
// Every animated node carries userData { anim, a, b, off? }; the "Meta" node carries the timeline.
// Photoreal surfaces are CC0 Poly Haven scans; lighting and reflections come from a real sky HDRI.
const MODEL_URL = '/models/tower.glb'
const ENV_URL = '/env/sky_1k.hdr'
const GROUND_FADE = [5.2, 9.5] // the grass field dissolves into the page between these radii

const clamp01 = (x) => Math.min(1, Math.max(0, x))
const span = (t, a, b) => clamp01((t - a) / (b - a))
const easeOut = (x) => 1 - Math.pow(1 - x, 3)
const easeBack = (x) => {
  const c1 = 1.5
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
}
const TRANSPARENT = new Set(['Glass', 'GlassDark', 'Rail'])

export function createScene(canvas, { onProgress } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0) // transparent: the page background shows through, exactly
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping // filmic response for a photographic look
  renderer.toneMappingExposure = 1.15

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200)

  // daylight: sky HDRI for fill + reflections (not shown as a backdrop), one warm sun for shadows
  const pmrem = new THREE.PMREMGenerator(renderer)
  let envTex = null
  new HDRLoader().load(ENV_URL, (hdr) => {
    if (disposed) return hdr.dispose()
    hdr.mapping = THREE.EquirectangularReflectionMapping
    envTex = pmrem.fromEquirectangular(hdr).texture
    hdr.dispose()
    scene.environment = envTex
  })
  scene.environmentIntensity = 1.1
  scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x8a7a62, 0.35))
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6)
  sun.position.set(9, 16, 7)
  sun.castShadow = true
  const big = !window.matchMedia('(max-width: 640px)').matches
  sun.shadow.mapSize.set(big ? 4096 : 2048, big ? 4096 : 2048)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 3
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 13, bottom: -10, near: 1, far: 50 })
  scene.add(sun)

  // screen-space ambient occlusion grounds every junction; desktop only
  const useAO = big
  let composer = null
  let aoPass = null
  if (useAO) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }))
    composer.addPass(new RenderPass(scene, camera))
    aoPass = new GTAOPass(scene, camera, 1, 1)
    aoPass.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.6, thickness: 1.0, scale: 1.0, samples: 16 })
    aoPass.blendIntensity = 1.0
    composer.addPass(aoPass)
    // the composer holds premultiplied colour; tone-map and sRGB-encode straight colour, then
    // premultiply again, or the grass fade-out would glow where it turns transparent
    const out = new OutputPass()
    out.material.fragmentShader = out.material.fragmentShader
      .replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv );\n\t\t\tgl_FragColor.rgb /= max( gl_FragColor.a, 1e-4 );')
      .replace(/(gl_FragColor = sRGBTransferOETF\( gl_FragColor \);\s*#endif)/, '$1\n\t\t\tgl_FragColor.rgb *= gl_FragColor.a;')
    composer.addPass(out)
  }

  // ---- model --------------------------------------------------------------------------
  const parts = []
  let meta = null
  let disposed = false
  const draco = new DRACOLoader() // decoder files are bundled by Vite via DRACOLoader's own URLs
  const maxAniso = renderer.capabilities.getMaxAnisotropy()

  function prepare(root) {
    root.traverse((o) => {
      if (!o.isMesh) return
      const name = o.material.name
      o.receiveShadow = true
      o.castShadow = !TRANSPARENT.has(name)
      if (TRANSPARENT.has(name)) {
        o.material.transparent = true
        o.material.depthWrite = false
      }
      if (name === 'Jali') {
        o.material.transparent = false
        o.material.alphaTest = 0.5
        o.material.alphaToCoverage = true
        o.material.side = THREE.DoubleSide
      }
      if (name === 'GroundGrass') fadeGround(o.material)
      for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (o.material[t]) o.material[t].anisotropy = maxAniso
    })

    root.traverse((o) => {
      const u = o.userData
      if (!u.anim) return
      const p = {
        obj: o,
        kind: u.anim,
        a: u.a,
        b: u.b,
        base: o.position.clone(),
        off: u.off ? new THREE.Vector3().fromArray(u.off) : null,
        mats: [],
      }
      if (p.kind === 'fade' || p.kind === 'drop') {
        o.traverse((m) => {
          if (!m.isMesh) return
          m.material = m.material.clone()
          p.mats.push({ m: m.material, opacity: m.material.opacity, transparent: m.material.transparent })
        })
      }
      parts.push(p)
    })
  }

  // dissolve the grass field radially so the site sits on the page without a hard edge
  function fadeGround(m) {
    m.transparent = true
    m.depthWrite = false
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFade = { value: new THREE.Vector2(...GROUND_FADE) }
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;\nuniform vec2 uFade;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= 1.0 - smoothstep(uFade.x, uFade.y, length(vGroundXZ));')
    }
  }

  function setOpacity(p, e) {
    for (const s of p.mats) {
      s.m.opacity = s.opacity * e
      s.m.transparent = s.transparent || e < 1
    }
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
        setOpacity(p, e)
        break
      case 'drop':
        o.position.y = p.base.y + (1 - easeBack(k)) * 2.2
        setOpacity(p, e)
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

  new GLTFLoader().setDRACOLoader(draco).load(MODEL_URL, (gltf) => {
    if (disposed) return
    const root = gltf.scene
    meta = root.getObjectByName('Meta')?.userData
    prepare(root)
    scene.add(root)
    lastFloor = -1
  })

  // ---- state / camera ---------------------------------------------------------------------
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
    if (meta) {
      const { floors, tFound, tFloor, roofStart, buildEnd, buildBy } = meta
      const t = clamp01(shown / buildBy) * buildEnd
      for (const p of parts) animate(p, t)

      let built = 0
      for (let i = 0; i < floors; i++) if (t >= tFound + i * tFloor + 0.85) built++
      const phase = t >= roofStart ? 'complete' : t < tFound ? 'foundation' : 'structure'
      if (built !== lastFloor || phase !== lastPhase) {
        lastFloor = built
        lastPhase = phase
        onProgress?.({ floor: built, total: floors, phase })
      }
    }

    // slow orbit as it rises; the camera lifts with the building
    const ang = 0.55 + shown * 1.5 + Math.sin(time * 0.15) * 0.05 + pointerX * 0.15
    const r = 38 - shown * 2.5
    camera.position.set(Math.sin(ang) * r, 7.5 + shown * 4.5 - pointerY * 1.2, Math.cos(ang) * r)
    target.set(0, 4.6 + shown * 1.6, 0)
    camera.lookAt(target)
  }

  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const narrow = w / h < 0.9
    camera.fov = narrow ? 60 : 32
    if (narrow) camera.setViewOffset(w, h, 0, h * 0.24, w, h)
    else camera.setViewOffset(w, h, -w * 0.22, 0, w, h)
    camera.updateProjectionMatrix()
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio())
      composer.setSize(w, h)
    }
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  resize()

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const timer = new THREE.Timer()
  let raf = 0
  let visible = true
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
  io.observe(canvas)

  function loop(now) {
    raf = requestAnimationFrame(loop)
    if (!visible) return
    timer.update(now)
    shown = reduced ? goal : shown + (goal - shown) * 0.09
    update(reduced ? 0 : timer.getElapsed())
    if (composer) composer.render()
    else renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)

  return {
    setProgress(p) {
      goal = clamp01(p)
    },
    destroy() {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('pointermove', onPointer)
      scene.traverse((o) => {
        o.geometry?.dispose()
        if (o.material) {
          o.material.map?.dispose()
          o.material.dispose()
        }
      })
      envTex?.dispose()
      pmrem.dispose()
      draco.dispose()
      aoPass?.dispose()
      composer?.dispose()
      renderer.dispose()
    },
  }
}
