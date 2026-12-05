import React from "react";
import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import WorkspaceApp from "./views/Workspace/WorkspaceApp";

const theme = createTheme({
  palette: {
    mode: "light",
    primary: { main: "#244c38" },
    secondary: { main: "#c98242" },
    background: { default: "#f4f5f1" }
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif'
  }
});

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <WorkspaceApp />
    </ThemeProvider>
  );
}
