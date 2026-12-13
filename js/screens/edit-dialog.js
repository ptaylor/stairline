import { patchTimeline } from "../api.js";
import {
  clear,
  errorMessage,
  formatBounds,
  toast,
} from "../ui.js";

const dialog = document.getElementById("edit-dialog");
const form = document.getElementById("edit-form");
const nameInput = document.getElementById("edit-name");
const descriptionInput = document.getElementById("edit-description");
const boundsNode = document.getElementById("edit-bounds");
const errorNode = document.getElementById("edit-error");
const cancelButton = document.getElementById("edit-cancel");
const saveButton = document.getElementById("edit-save");

let current = null;
let savedCallback = null;

function reset() {
  current = null;
  savedCallback = null;
  saveButton.disabled = false;
  errorNode.hidden = true;
  errorNode.textContent = "";
}

if (cancelButton) {
  cancelButton.addEventListener("click", () => dialog.close());
}
if (dialog) {
  dialog.addEventListener("close", reset);
}
if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!current) return;
    const name = nameInput.value.trim();
    const description = descriptionInput.value.trim();
    if (!name) {
      errorNode.textContent = "Give the timeline a name.";
      errorNode.hidden = false;
      nameInput.focus();
      return;
    }
    if (!description) {
      errorNode.textContent = "Give the timeline a description.";
      errorNode.hidden = false;
      descriptionInput.focus();
      return;
    }
    errorNode.hidden = true;
    saveButton.disabled = true;
    try {
      await patchTimeline(current.id, { name, description });
      dialog.close();
      toast("Timeline updated.");
      const callback = savedCallback;
      reset();
      if (callback) callback();
    } catch (error) {
      errorNode.textContent = errorMessage(error);
      errorNode.hidden = false;
      saveButton.disabled = false;
    }
  });
}

export function openEditDialog(timeline, onSaved = null) {
  if (!dialog || !timeline) return;
  current = timeline;
  savedCallback = onSaved;
  nameInput.value = timeline.name || "";
  descriptionInput.value = timeline.description || "";
  boundsNode.textContent = formatBounds(timeline.bounds);
  clear(errorNode);
  errorNode.hidden = true;
  saveButton.disabled = false;
  dialog.showModal();
  window.setTimeout(() => {
    nameInput.focus();
    nameInput.select();
  }, 30);
}
