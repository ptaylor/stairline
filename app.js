import { startRouter } from "./js/router.js";
import { renderCreate } from "./js/screens/create.js";
import { renderList } from "./js/screens/list.js";
import { renderMetadata } from "./js/screens/metadata.js";
import { renderSettings } from "./js/screens/settings.js";
import { renderViewer } from "./js/screens/viewer-screen.js";
import { errorMessage, toast } from "./js/ui.js";

const view = document.getElementById("view");

function titleFor(route) {
  if (route.name === "settings") return "Settings · StairLíne";
  if (route.name === "create") return "New timeline · StairLíne";
  if (route.name === "metadata") return "LLM metadata · StairLíne";
  if (route.name === "viewer") return "Timeline · StairLíne";
  return "StairLíne";
}

function render(route) {
  document.title = titleFor(route);
  document.body.dataset.route = route.name;
  window.scrollTo(0, 0);
  switch (route.name) {
    case "settings":
      renderSettings(view);
      break;
    case "create":
      renderCreate(view);
      break;
    case "viewer":
      renderViewer(view, route.id);
      break;
    case "metadata":
      renderMetadata(view, route.id);
      break;
    default:
      renderList(view);
  }
  view.focus({ preventScroll: true });
}

window.addEventListener("unhandledrejection", (event) => {
  toast(errorMessage(event.reason), "error");
});

startRouter(render);
