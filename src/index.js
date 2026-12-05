import React from "react";
import { createRoot } from "react-dom/client";
import store from "./store/index";
import App from './App';

// Easy access to the redux store for dev
// window.store = store;

const root = createRoot(document.getElementById("root"));

root.render(<App store={store} />);
