import { addons } from "storybook/manager-api";
import { create } from "storybook/theming";
addons.setConfig({
  theme: create({
    base: "light",
    brandTitle: "Контекст",
    brandUrl: "./",
    brandTarget: "_self",
    colorPrimary: "#367443",
    colorSecondary: "#367443",
    appBg: "#f6f7f5",
    appBorderColor: "#e4e7e2",
    textColor: "#1b201d",
    barSelectedColor: "#367443",
    barHoverColor: "#245632",
    appBorderRadius: 10,
  }),
});
