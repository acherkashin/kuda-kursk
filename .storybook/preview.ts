import type { Preview } from "@storybook/react-vite";

import "../src/styles/index.css";

const preview: Preview = {
  parameters: {
    actions: { argTypesRegex: "^on[A-Z].*" },
    backgrounds: {
      default: "Фон страницы",
      // Значения должны быть конкретными цветами: тулбар Storybook рисует
      // из них свотчи, var() в свотчах не работает.
      // Синхронизировать с токенами :root в src/styles/index.css.
      values: [
        { name: "Фон страницы", value: "#F5F6F7" },
        { name: "Поверхность", value: "#FFFFFF" },
        { name: "Поверхность (ниже)", value: "#F4F4F5" }
      ]
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i
      }
    }
  }
};

export default preview;
