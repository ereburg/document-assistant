// Same idea as next-themes disableTransitionOnChange: hold transitions off for one tick
// while the theme class changes, then restore them so hover and press motion keep working.
export const themeTransitionBlocker =
  "*,*::before,*::after{-webkit-transition:none!important;-moz-transition:none!important;-o-transition:none!important;-ms-transition:none!important;transition:none!important}";

export function runWithoutColorTransition(apply: () => void, doc: Document = document) {
  const view = doc.defaultView;
  if (!view) {
    apply();
    return;
  }
  const style = doc.createElement("style");
  style.appendChild(doc.createTextNode(themeTransitionBlocker));
  doc.head.appendChild(style);
  try {
    apply();
    view.getComputedStyle(doc.body ?? doc.documentElement);
  } finally {
    view.setTimeout(() => {
      style.remove();
    }, 1);
  }
}
