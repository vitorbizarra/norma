try {
  var t = localStorage.getItem("norma.theme");
  if (t !== "light" && t !== "dark") t = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.palette = localStorage.getItem("norma.palette") || "default";
} catch (e) {}
