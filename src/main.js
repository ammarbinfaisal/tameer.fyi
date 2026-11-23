import { hydrate, mount } from 'svelte'
import './app.css'
import App from './App.svelte'

const target = document.getElementById('app')
// In production the page is prerendered (see scripts/prerender.js), so hydrate it.
const app = target.firstElementChild ? hydrate(App, { target }) : mount(App, { target })

export default app
