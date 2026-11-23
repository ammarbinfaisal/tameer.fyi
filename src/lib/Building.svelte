<script>
  import { onMount } from 'svelte'
  import { createScene } from './scene.js'

  let { progress = 0, onprogress } = $props()
  let canvas
  let api = $state()

  onMount(() => {
    api = createScene(canvas, { onProgress: (p) => onprogress?.(p) })
    return () => api.destroy()
  })

  $effect(() => {
    api?.setProgress(progress)
  })
</script>

<canvas bind:this={canvas} aria-label="A building rising floor by floor as you scroll"></canvas>

<style>
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
