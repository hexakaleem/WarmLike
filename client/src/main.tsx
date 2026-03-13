import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// Suppress benign ResizeObserver loop errors (common in Chrome/Edge, doesn't affect functionality)
// This prevents the Vite error overlay from triggering on harmless warnings
const resizeObserverErr = (e: ErrorEvent) => {
    if (e.message === 'ResizeObserver loop limit exceeded' ||
        e.message === 'ResizeObserver loop completed with undelivered notifications.' ||
        e.message?.includes('ResizeObserver')) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
    }
};

// Also handle unhandled promise rejections with ResizeObserver
const unhandledRejection = (e: PromiseRejectionEvent) => {
    if (e.reason?.message?.includes?.('ResizeObserver')) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
    }
};

window.addEventListener('error', resizeObserverErr);
window.addEventListener('unhandledrejection', unhandledRejection);

createRoot(document.getElementById("root")!).render(<App />);
