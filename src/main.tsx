import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "@digital-go-jp/design-tokens/dist/tokens.css";
import "@fontsource-variable/noto-sans-jp";
import "./styles.css";
import "./dads.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
