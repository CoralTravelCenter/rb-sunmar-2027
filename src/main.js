import "./styles"; // index.js из styles (если используешь styles watcher)
import parts from "./markup";
import initsMap from "./scripts";
import {setupLocalCdnAssetRewrite} from "./lib/rewriteAssetsDev.js";

const CONTAINER_ID = "monkey-app";
const FLAG = "monkeyMounted";
const CDN_BASE = "http://localhost:3001";
let teardownAssetRewrite = null;
let blockTeardowns = [];

function teardownBlocks() {
  blockTeardowns.forEach((teardown) => {
    try {
      teardown();
    } catch (error) {
      console.warn(error);
    }
  });
  blockTeardowns = [];
}

async function mount(container, {force = false} = {}) {
  if (!force && container.dataset[FLAG] === "1") return;

  teardownAssetRewrite?.();
  teardownAssetRewrite = null;
  teardownBlocks();

  if (force) {
    container.innerHTML = "";
    delete container.dataset[FLAG];
  }

  for (const part of parts) {
    if (typeof part?.html === "string" && part.html.trim()) {
      container.insertAdjacentHTML("beforeend", part.html);
    }
  }

  container.dataset[FLAG] = "1";
  document.documentElement.style.setProperty("--cdn-prefix", CDN_BASE);
  teardownAssetRewrite = setupLocalCdnAssetRewrite({
    root: container,
    cdnBase: CDN_BASE,
    enabled: true, // dev-only (потому что этот код будет жить только в dev bundle)
  });

  for (const part of parts) {
    const init = part?.key ? initsMap.get(part.key) : null;
    if (typeof init !== "function") continue;

    const teardown = await init(container);
    if (typeof teardown === "function") blockTeardowns.push(teardown);
  }
}

(() => {
  const container = document.getElementById(CONTAINER_ID);
  if (!container) return;
  mount(container);
})();

if (import.meta.hot) {
  import.meta.hot.accept(["./markup", "./scripts", "./styles"], async ([nextMarkupModule, nextScriptsModule]) => {
    const container = document.getElementById(CONTAINER_ID);

    if (!container) {
      return;
    }

    if (nextMarkupModule?.default) {
      parts.length = 0;
      parts.push(...nextMarkupModule.default);
    }

    if (nextScriptsModule?.default instanceof Map) {
      initsMap.clear();
      nextScriptsModule.default.forEach((value, key) => {
        initsMap.set(key, value);
      });
    }

    await mount(container, {force: true});
  });

  import.meta.hot.dispose(() => {
    teardownBlocks();
    teardownAssetRewrite?.();
    teardownAssetRewrite = null;
  });
}
