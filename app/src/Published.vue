<script setup>
import { ref } from "vue";
import { finishPublishing } from "./published.js";
import { sourcePath, sourceUrl } from "./remote.js";

// Where the publish service sends the browser. The tab the user came from
// learns about the gist through localStorage (published.js).
const home = import.meta.env.BASE_URL;
const record = finishPublishing(location.hash);
const source = record && { kind: "gist", id: record.gist };
const link = record && new URL(home + sourcePath(source), location.href).href;
// Without the submission's ref, so a reload or a copied address is harmless.
if (record) history.replaceState(null, "", `#gist=${record.gist}`);
const message = ref("");
async function copy(event) {
  const field = event.target.elements.link;
  field.select();
  try {
    await navigator.clipboard.writeText(field.value);
    message.value = "Copied";
  } catch {
    message.value = "Copy the selected text with your browser.";
  }
}
</script>

<template>
  <main class="published">
    <template v-if="record">
      <h1>{{ record.updated ? "Updated" : "Published" }}: {{ record.title }}</h1>
      <form class="link-form" @submit.prevent="copy">
        <input name="link" readonly :value="link" aria-label="Link to the collection" @focus="$event.target.select()">
        <button type="submit" class="primary">Copy link</button>
      </form>
      <p role="status">{{ message }}</p>
      <p v-if="record.owner">Saved in the GitHub account <strong>@{{ record.owner }}</strong>. Not yours?
        <a :href="sourceUrl(source)" target="_blank" rel="noopener">Delete the gist</a>, then sign out of GitHub.</p>
      <p>Anyone with this link can open the collection. <a :href="link">See it as a reader</a>, or
        <a :href="sourceUrl(source)" target="_blank" rel="noopener">view the gist on GitHub</a>.</p>
      <p v-if="record.unsaved" role="alert">Browser storage is full or off, so the playground won’t remember this link. Copy it now.</p>
      <p v-else>You can close this tab. Your collection is still open in the other one, where you can publish changes to the same link.</p>
    </template>
    <template v-else>
      <h1>Nothing was published from here</h1>
      <p>This page shows the link after publishing a collection in this browser.</p>
      <p><a :href="home">Go to the playground</a></p>
    </template>
  </main>
</template>

<style scoped>
.published { flex: none; display: block; width: min(560px, calc(100% - 24px)); margin: 12vh auto auto; padding: 24px;
  border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
h1 { margin-bottom: 16px; font-size: 19px; font-weight: 700; overflow-wrap: anywhere; }
p { margin-top: 12px; color: var(--dim); }
a { color: var(--accent); text-decoration: underline; }
</style>
