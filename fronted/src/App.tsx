import { Suspense } from "react";
import { Box, CircularProgress, ThemeProvider } from "@mui/material";
import theme from "./theme/theme";

import { AuthProvider } from "./contexts/AuthContext";
import AppRoutes from "./routes";

function App() {
  return (
    <ThemeProvider theme={theme}>
      <AuthProvider>
        <Suspense
          fallback={
            <Box
              sx={{
                minHeight: "60vh",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CircularProgress />
            </Box>
          }
        >
          <AppRoutes />
        </Suspense>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
