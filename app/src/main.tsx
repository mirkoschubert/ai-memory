import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { StoreProvider } from "@/lib/store"

// In `pnpm dev` a mock of window.claude serves invented data; the build never contains it.
if (import.meta.env.DEV) await import("./dev/mock-claude")

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <StoreProvider>
        <App />
      </StoreProvider>
    </ThemeProvider>
  </StrictMode>
)
