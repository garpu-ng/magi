import { mount } from "svelte";
// Fonts are bundled (bible 10.4): no CDN, identical offline in browser and desktop.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/noto-sans-jp";
import "@fontsource/shippori-mincho-b1/800.css";
import "./styles/tokens.css";
import "./styles/base.css";
import App from "./App.svelte";

mount(App, { target: document.getElementById("app")! });
