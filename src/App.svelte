<script>
  import { onMount } from 'svelte'
  import Building from './lib/Building.svelte'
  import { reveal, words } from './lib/reveal.js'

  let story
  let scroll = $state(0)
  let progress = $state({ floor: 0, total: 10, phase: 'foundation' })
  const pct = $derived(Math.round((progress.floor / progress.total) * 100))
  const label = $derived(
    {
      foundation: 'Breaking ground',
      structure: `Raising floor ${String(Math.min(progress.floor + 1, progress.total)).padStart(2, '0')}`,
      complete: 'Ready for possession',
    }[progress.phase]
  )

  onMount(() => {
    const onScroll = () => {
      const r = story.getBoundingClientRect()
      const total = r.height - window.innerHeight
      scroll = Math.min(1, Math.max(0, -r.top / total))
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  })

  const chapters = [
    {
      tag: '01 — Foundation',
      title: 'Every landmark begins beneath the earth.',
      body: 'Before a single wall rises, we study the soil, the sun and the street. Deep foundations, honest materials and engineering meant to outlast generations.',
    },
    {
      tag: '02 — Residences',
      title: 'Homes of quiet distinction in Aligarh & Lucknow.',
      body: 'From the scholarly avenues of Aligarh to the Nawabi grace of Lucknow, we plan, construct and sell our own apartment residences, where old-world tehzeeb meets the ease of modern living.',
      cities: true,
    },
    {
      tag: '03 — Craft',
      title: 'Light, air and a finish worth lingering over.',
      body: 'Sunlit, cross-ventilated layouts. Generous balconies. Fittings chosen with the care we would want for our own families, because every floor carries our name.',
    },
    {
      tag: '04 — Possession',
      title: 'And then, the keys are yours.',
      body: 'One company from the land to the final handover. Because every project is our own, there are no intermediaries: just transparent pricing and paperwork as clear as the view from your window.',
      cta: true,
    },
  ]

  const cities = [
    {
      name: 'Aligarh',
      line: 'A city of letters and legacy.',
      body: 'Thoughtfully planned apartments close to the institutions, markets and neighbourhoods that make Aligarh feel like home, crafted for families who value tradition and comfort in equal measure.',
    },
    {
      name: 'Lucknow',
      line: 'Where grace is a way of life.',
      body: 'Refined residences in the city of tehzeeb, where Awadhi elegance meets contemporary design and every evening ends on a balcony worth coming home to.',
    },
  ]

  const promises = [
    ['Only our own projects', 'We buy the land, design, construct and sell every building ourselves. We don’t take construction work for hire, so one name answers for all of it.'],
    ['Built to endure', 'Structural engineering, materials and site supervision held to the standard of a home we would live in.'],
    ['Plans that breathe', 'Natural light, cross-ventilation and layouts that make every square foot earn its place.'],
    ['Clear from day one', 'Transparent pricing, documented specifications and possession timelines we put in writing.'],
  ]

  const stats = [
    ['02', 'Cities: Aligarh & Lucknow'],
    ['100%', 'Our own projects, never for hire'],
    ['01', 'Focus: apartment living'],
    ['∞', 'Attention to detail'],
  ]
</script>

<header class="nav">
  <a href="#top" class="mark" aria-label="Tameer Infra Developers, home">
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <rect x="5" y="3" width="14" height="18" fill="none" stroke="currentColor" stroke-width="1.6" />
      <path d="M5 9h14M5 15h14" stroke="currentColor" stroke-width="1.6" />
      <rect x="5" y="3" width="14" height="2.5" fill="var(--accent)" />
    </svg>
    <span>Tameer <em>Infra Developers</em></span>
  </a>
  <nav aria-label="Primary">
    <a href="#residences">Residences</a>
    <a href="#why">Why Tameer</a>
    <a href="#contact" class="cta">Book a visit</a>
  </nav>
</header>

<main id="top">
  <!-- Scroll-driven build -->
  <section class="story" bind:this={story} aria-label="Our story">
    <div class="sticky">
      <div class="stage"><Building progress={scroll} onprogress={(p) => (progress = p)} /></div>
      <div class="readout" aria-hidden="true">
        <div class="row">
          <span>{label}</span>
          <span class="num">{String(progress.floor).padStart(2, '0')}/{String(progress.total).padStart(2, '0')}</span>
        </div>
        <div class="bar"><i style="width:{pct}%"></i></div>
      </div>
      <div class="cue" class:hide={scroll > 0.02} aria-hidden="true">
        <span>Scroll to build</span><i></i>
      </div>
    </div>

    <div class="chapters">
      <article class="chapter hero" use:reveal={{ repeat: true, threshold: 0.2 }}>
        <div class="copy">
          <p class="eyebrow fx" style="--d:0">Real Estate &amp; Construction · Aligarh · Lucknow</p>
          <h1 class="split">
            {#each words('We build what lasts.') as w, i}<span class="wl"><span class="w" style="--i:{i}">{w}</span></span>{' '}{/each}
          </h1>
          <p class="lede fx" style="--d:5">
            Tameer Infra Developers is a real estate construction company that builds only its own
            projects: apartment residences in Aligarh and Lucknow, planned, built and sold by us, floor by floor.
          </p>
          <div class="actions fx" style="--d:7">
            <a href="#residences" class="btn primary">Explore residences</a>
            <a href="#contact" class="btn">Book a site visit</a>
          </div>
        </div>
      </article>

      {#each chapters as c}
        <article class="chapter" use:reveal={{ repeat: true, threshold: 0.45 }}>
          <div class="copy">
            <p class="tag fx" style="--d:0">{c.tag}</p>
            <h2 class="split">
              {#each words(c.title) as w, i}<span class="wl"><span class="w" style="--i:{i}">{w}</span></span>{' '}{/each}
            </h2>
            <p class="body fx" style="--d:6">{c.body}</p>
            {#if c.cities}
              <div class="chips fx" style="--d:8"><span>Aligarh</span><span>Lucknow</span></div>
            {/if}
            {#if c.cta}
              <div class="actions fx" style="--d:8">
                <a href="#contact" class="btn primary">Enquire about a flat</a>
              </div>
            {/if}
          </div>
        </article>
      {/each}
    </div>
  </section>

  <section class="stats" use:reveal>
    {#each stats as [n, l], i}
      <div class="fx" style="--d:{i}"><strong class="num">{n}</strong><span>{l}</span></div>
    {/each}
  </section>

  <section id="residences" class="block">
    <header use:reveal>
      <p class="tag fx">Residences</p>
      <h2 class="split">
        {#each words('Two cities. One promise of home.') as w, i}<span class="wl"><span class="w" style="--i:{i}">{w}</span></span>{' '}{/each}
      </h2>
    </header>
    <div class="cities">
      {#each cities as c, i}
        <article class="city" use:reveal>
          <span class="idx num fx" style="--d:0">{String(i + 1).padStart(2, '0')}</span>
          <h3 class="fx" style="--d:1">Flats in {c.name}</h3>
          <p class="line fx" style="--d:2">{c.line}</p>
          <p class="fx" style="--d:3">{c.body}</p>
          <a class="link fx" style="--d:4" href="#contact">Enquire for {c.name} →</a>
        </article>
      {/each}
    </div>
  </section>

  <section id="why" class="block">
    <header use:reveal>
      <p class="tag fx">Why Tameer</p>
      <h2 class="split">
        {#each words('We don’t build for hire. We build our own.') as w, i}<span class="wl"><span class="w" style="--i:{i}">{w}</span></span>{' '}{/each}
      </h2>
    </header>
    <div class="grid" use:reveal>
      {#each promises as [t, d], i}
        <article class="card fx" style="--d:{i}">
          <span class="idx num">{String(i + 1).padStart(2, '0')}</span>
          <h3>{t}</h3>
          <p>{d}</p>
        </article>
      {/each}
    </div>
  </section>

  <section id="contact" class="block contact" use:reveal>
    <p class="tag fx">Visit us</p>
    <h2 class="split big">
      {#each words('Come see where your next chapter will be written.') as w, i}<span class="wl"><span class="w" style="--i:{i}">{w}</span></span>{' '}{/each}
    </h2>
    <p class="body fx" style="--d:6">
      Walk the site, see the plans and meet the people building your home, in Aligarh or Lucknow.
    </p>
    <div class="actions fx" style="--d:8">
      <a class="btn primary" href="tel:+919695271076">Call +91 96952 71076</a>
      <a
        class="btn wa"
        href="https://wa.me/919695271076?text=Hi%20Tameer%2C%20I%27d%20like%20to%20know%20more%20about%20your%20flats."
        target="_blank"
        rel="noopener"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>
        WhatsApp us
      </a>
    </div>
  </section>
</main>

<footer>
  <span>© {new Date().getFullYear()} Tameer Infra Developers · Aligarh · Lucknow</span>
  <a class="num" href="tel:+919695271076">+91 96952 71076</a>
</footer>

<a
  class="fab"
  href="https://wa.me/919695271076?text=Hi%20Tameer%2C%20I%27d%20like%20to%20know%20more%20about%20your%20flats."
  target="_blank"
  rel="noopener"
  aria-label="Chat with Tameer Infra Developers on WhatsApp"
>
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>
</a>

<style>
  .nav {
    position: fixed;
    inset: 0 0 auto 0;
    z-index: 10;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 18px var(--gutter);
    backdrop-filter: blur(10px);
    background: color-mix(in srgb, var(--bg) 72%, transparent);
  }
  .mark {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 600;
    letter-spacing: -0.01em;
    font-family: var(--font-display);
    font-size: var(--t1);
  }
  .mark em {
    font-style: normal;
    font-weight: 400;
    color: var(--muted);
    font-family: var(--font-text);
    font-size: var(--t0);
  }
  nav {
    display: flex;
    gap: 28px;
    align-items: center;
    font-size: var(--t0);
  }
  nav a:hover {
    color: var(--accent-ink);
  }
  .cta {
    border: 1px solid var(--ink);
    padding: 7px 14px;
  }

  /* ---- scroll story ---- */
  .story {
    position: relative;
  }
  .sticky {
    position: sticky;
    top: 0;
    height: 100svh;
    overflow: hidden;
  }
  .stage {
    position: absolute;
    inset: var(--nav-h) 0 0 0; /* canvas starts below the fixed nav, never under it */
  }
  .chapters {
    position: relative;
    margin-top: -100svh;
    pointer-events: none;
  }
  .chapter {
    min-height: 100svh;
    display: flex;
    align-items: center;
    padding: 80px var(--gutter);
  }
  .chapter .copy {
    max-width: 500px;
  }
  .chapter a {
    pointer-events: auto;
  }
  .eyebrow,
  .tag {
    font-size: var(--t-1);
    text-transform: uppercase;
    letter-spacing: 0.16em;
    color: var(--accent-ink);
    margin: 0 0 18px;
    font-weight: 600;
  }
  .eyebrow {

  }
  h1 {
    font-size: var(--fs-hero);
    line-height: 1;
    letter-spacing: -0.02em;
    font-weight: 500;
    margin: 0 0 24px;
    font-family: var(--font-display);
  }
  .chapter h2 {
    font-size: var(--fs-h2);
    line-height: 1.04;
    letter-spacing: -0.015em;
    font-weight: 500;
    margin: 0 0 22px;
    font-family: var(--font-display);
  }
  .lede,
  .body {
    font-size: var(--fs-lede);
    line-height: var(--lh-body);
    color: var(--muted);
    max-width: 440px;
    margin: 0 0 30px;
  }
  .chips {
    display: flex;
    gap: 8px;
  }
  .chips span {
    font-size: var(--t-1);
    padding: 6px 12px;
    border: 1px solid var(--line);
    background: var(--bg);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .actions {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
  }
  .btn {
    display: inline-block;
    padding: 13px 22px;
    font-size: var(--t0);
    border: 1px solid var(--ink);
    background: var(--bg);
    transition: background 0.2s, color 0.2s, border-color 0.2s;
    font-weight: 500;
  }
  .btn:hover {
    background: var(--ink);
    color: var(--bg);
  }
  .btn.primary {
    background: var(--ink);
    color: var(--bg);
  }
  .btn.primary:hover {
    background: var(--accent-ink);
    border-color: var(--accent-ink);
  }

  .readout {
    position: absolute;
    right: calc(var(--gutter) + 68px);
    bottom: 32px;
    width: 240px;
    font-size: var(--t-1);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .readout .row {
    display: flex;
    justify-content: space-between;
    margin-bottom: 8px;
  }
  .bar {
    height: 2px;
    background: var(--line);
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
    transition: width 0.4s ease;
  }
  .cue {
    position: absolute;
    left: var(--gutter);
    bottom: 32px;
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: var(--t-1);
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: var(--muted);
    transition: opacity 0.4s;
  }
  .cue i {
    width: 1px;
    height: 36px;
    background: linear-gradient(var(--accent), transparent);
    animation: drip 1.6s ease-in-out infinite;
    transform-origin: top;
  }
  .cue.hide {
    opacity: 0;
  }
  @keyframes drip {
    0% { transform: scaleY(0); }
    60% { transform: scaleY(1); opacity: 1; }
    100% { transform: scaleY(1); opacity: 0; }
  }

  /* ---- sections ---- */
  .stats {
    position: relative;
    background: var(--bg);
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  .stats div {
    padding: 36px var(--gutter);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .stats div + div {
    border-left: 1px solid var(--line);
  }
  .stats strong {
    font-size: var(--t4);
    font-weight: 400;
    letter-spacing: -0.02em;
    font-family: var(--font-display);
    line-height: 1;
  }
  .stats span {
    font-size: var(--t0);
    color: var(--muted);
  }

  .block {
    padding: 120px var(--gutter);
  }
  .block > header h2,
  .contact h2 {
    font-size: var(--fs-h2);
    font-weight: 500;
    line-height: 1.04;
    letter-spacing: -0.015em;
    margin: 0 0 56px;
    max-width: 900px;
    font-family: var(--font-display);
  }
  .idx {
    font-size: var(--t-1);
    color: var(--accent-ink);
    font-weight: 600;
    letter-spacing: 0.08em;
  }

  .cities {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 24px;
  }
  .city {
    border-top: 1px solid var(--ink);
    padding: 28px 0 0;
  }
  .city h3 {
    font-size: var(--fs-h3);
    font-weight: 500;
    letter-spacing: -0.015em;
    margin: 28px 0 8px;
    font-family: var(--font-display);
    line-height: 1.04;
  }
  .city .line {
    font-size: var(--t1);
    font-style: italic;
    margin: 0 0 18px;
    color: var(--ink);
    font-family: var(--font-display);
    line-height: 1.3;
  }
  .city p {
    color: var(--muted);
    line-height: var(--lh-body);
    max-width: 480px;
    margin: 0 0 24px;
  }
  .link {
    font-size: var(--t0);
    color: var(--link);
    border-bottom: 1px solid currentColor;
    padding-bottom: 2px;
    font-weight: 500;
  }
  .link:hover {
    color: var(--accent-ink);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 1px;
    background: var(--line);
    border: 1px solid var(--line);
  }
  .card {
    background: var(--bg);
    padding: 32px 28px 40px;
    transition: background 0.2s;
  }
  .card:hover {
    background: var(--surface);
  }
  .card h3 {
    font-size: var(--t1);
    font-weight: 500;
    margin: 40px 0 12px;
    letter-spacing: -0.01em;
    font-family: var(--font-display);
  }
  .card p {
    margin: 0;
    color: var(--muted);
    line-height: var(--lh-body);
    font-size: var(--t0);
  }

  .btn.wa {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .btn.wa:hover {
    background: var(--whatsapp);
    border-color: var(--whatsapp);
    color: #fff;
  }
  .fab {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 20;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--whatsapp);
    color: #fff;
    box-shadow:
      0 2px 4px rgb(var(--shadow) / 0.12),
      0 10px 24px rgb(var(--shadow) / 0.2);
    transition: transform 0.2s;
  }
  .fab:hover {
    transform: scale(1.06);
  }
  .contact h2.big {
    margin-bottom: 24px;
  }

  footer {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    padding: 28px calc(var(--gutter) + 68px) 28px var(--gutter);
    border-top: 1px solid var(--line);
    font-size: var(--t0);
  }

  @media (max-width: 860px) {
    .grid,
    .stats {
      grid-template-columns: 1fr 1fr;
    }
    .stats div:nth-child(3) {
      border-left: 0;
    }
    .stats div:nth-child(n + 3) {
      border-top: 1px solid var(--line);
    }
    .cities {
      grid-template-columns: 1fr;
      gap: 56px;
    }
  }
  @media (max-width: 640px) {
    nav a:not(.cta) {
      display: none;
    }
    .mark em {
      display: none;
    }
    .chapter {
      align-items: flex-end;
      padding-bottom: 96px;
    }
    .chapter .copy {
      background: color-mix(in srgb, var(--bg) 82%, transparent);
      backdrop-filter: blur(6px);
      padding: 16px;
      margin: 0 -16px;
    }
    .lede,
    .body {
      margin-bottom: 22px;
    }
    .readout {
      left: var(--gutter);
      right: 88px;
      bottom: 24px;
      width: auto;
    }
    .cue {
      display: none;
    }
    .grid {
      grid-template-columns: 1fr;
    }
    .block {
      padding: 80px var(--gutter);
    }
  }
</style>
