import { createApp } from "vue";
import App from "../App.vue";
import "../style.css";

const app = createApp(App, { source: "examples" });
app.mount("#app");

// The dev server swaps changed modules in place. The page holds a Python
// worker and a GPU player, which a swap would orphan: unmount (which ends
// them) and let the dev server reload the page.
if (import.meta.hot) {
  import.meta.hot.dispose(() => app.unmount());
  import.meta.hot.accept(() => import.meta.hot.invalidate());
}
