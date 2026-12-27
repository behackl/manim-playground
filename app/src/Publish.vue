<script setup>
import { computed, nextTick, ref, watch } from "vue";
import SceneLink from "./SceneLink.vue";
import { sourcePath } from "./remote.js";
import { displayName } from "./scenes.js";
import { beginPublishing, collectionFiles, fingerprint, publishProblem } from "./published.js";

// Share the user's own work: the open scene in a link that contains it, and the
// collection, or the scene on its own (`collection.single`), as a gist.
//
// Publishing is a form to the service (publish/server.js) in a new tab, so this
// page keeps its Python session. The link shows up here afterwards.
const props = defineProps({
  collection: { type: Object, required: true },
  scenes: { type: Array, required: true },
  scene: { type: Object, default: null }, // the open one, if any
  record: { type: Object, default: null }, // the last time it was published
  gist: { type: Boolean, default: true }, // whether to offer publishing
});
// Set at build time (README, "Publish service"). Without a service there are only links.
const address = import.meta.env.VITE_PUBLISH_URL;
const service = address && new URL(address, location.href).href;
const privacy = service && new URL("privacy", service.replace(/\/?$/, "/")).href;
const publishable = computed(() => !!service && props.gist);
const what = computed(() => props.collection.single ? "scene" : "collection");
// A copy of a gist that this browser hasn't published: maybe it is theirs.
const source = computed(() => props.record ? null : props.collection.source);
const dialog = ref(null);
const form = ref(null);
const payload = ref("");
const message = ref("");
const link = computed(() => props.record
  && new URL(import.meta.env.BASE_URL + sourcePath({ kind: "gist", id: props.record.gist }), location.href).href);
const problem = computed(() => publishProblem(props.collection, props.scenes));
const changed = computed(() => props.record?.print !== fingerprint(props.collection.title, collectionFiles(props.collection, props.scenes)));

watch(() => props.record?.at, () => { message.value = props.record ? "Published" : ""; });

async function publish(options) {
  message.value = "";
  try {
    payload.value = JSON.stringify(beginPublishing(props.collection, props.scenes, options));
  } catch {
    message.value = "Browser storage is full or off, so the link could not be kept. Nothing was sent.";
    return;
  }
  await nextTick();
  form.value.submit();
  payload.value = "";
  message.value = "Continue in the new tab.";
}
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
  <button type="button" class="publish" aria-haspopup="dialog" @click="dialog.showModal()">
    Share<span v-if="publishable && record && changed" class="dot-changed" title="Changed since you published it"></span>
  </button>
  <dialog ref="dialog" aria-labelledby="publish-heading" @close="message = ''">
    <header>
      <h2 id="publish-heading">Share “{{ scene && !collection.single ? displayName(scene) : collection.title }}”</h2>
      <button type="button" class="icon" aria-label="Close" @click="dialog.close()">×</button>
    </header>
    <SceneLink v-if="scene" :scene="scene" :publishable="publishable" />
    <template v-if="publishable">
    <h3 v-if="scene">{{ collection.single ? "Short link, saved to GitHub" : `The whole collection “${collection.title}”` }}</h3>
    <template v-if="record">
      <form class="row" @submit.prevent="copy">
        <label>Link for everyone
          <input name="link" readonly :value="link" @focus="$event.target.select()">
        </label>
        <button type="submit">Copy</button>
      </form>
      <p v-if="changed"><strong>You changed this {{ what }} since publishing it.</strong>
        The link still shows the version from {{ new Date(record.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) }}.</p>
      <p v-else>The link shows this version. Publish again after changing something: the link stays the same.</p>
    </template>
    <p v-else-if="collection.single">For a link you can update later. The scene is saved as an unlisted gist in your GitHub account;
      anyone with the link can read it. Readers don’t need an account.</p>
    <p v-else>Get one link to all scenes, in this order. They are saved as an unlisted gist in
      your GitHub account; anyone with the link can read them. Readers don’t need an account.</p>
    <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
    <div class="actions">
      <button type="button" :class="{ primary: !scene }" :disabled="!!problem || (record && !changed)" @click="publish({})">
        {{ record ? "Publish changes" : "Publish with GitHub" }}
      </button>
      <button v-if="record" type="button" class="link" :disabled="!!problem" @click="publish({ asNew: true })">Publish as a new gist</button>
      <span role="status">{{ message }}</span>
    </div>
    <p v-if="source">This is a copy of a gist by @{{ source.owner }}. Is that you?
      <button type="button" class="link" :disabled="!!problem" @click="publish({ source })">Update the original gist</button>
      instead, and its link shows your version.</p>
    <p class="privacy">What you publish passes through our publishing service, which keeps no copy.
      <a :href="privacy" target="_blank" rel="noopener">Data protection</a></p>
    <form ref="form" :action="service" method="post" enctype="multipart/form-data" target="_blank" rel="noopener" hidden>
      <input type="hidden" name="collection" :value="payload">
    </form>
    </template>
  </dialog>
</template>

<style scoped>
.publish { flex: none; margin-left: auto; }
h3 { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
.dot-changed { width: 7px; height: 7px; border-radius: 50%; background: var(--warn); }
dialog { margin: auto; padding: 18px; width: min(460px, calc(100vw - 24px)); border: 1px solid var(--line);
  border-radius: 12px; background: var(--surface); color: var(--text); font-size: 13px; }
dialog::backdrop { background: var(--backdrop); }
header, .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
header h2 { font-weight: 700; font-size: 17px; overflow-wrap: anywhere; }
.row { margin-top: 12px; align-items: flex-end; }
label { font-weight: 600; min-width: 0; flex: 1; }
input { display: block; width: 100%; padding: 6px; margin-top: 4px; background: var(--editor);
  font: 12px/1.6 ui-monospace, monospace; border: 1px solid var(--line); border-radius: 6px; }
p { margin-top: 10px; color: var(--dim); }
.privacy { margin-top: 14px; font-size: 12px; }
.privacy a { color: var(--accent); text-decoration: underline; }
.problem { color: var(--error-text); }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 14px; }
</style>
