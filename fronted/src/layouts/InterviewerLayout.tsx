import { useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import {
  AppBar,
  Toolbar,
  Typography,
  Box,
  Avatar,
  IconButton,
  Menu,
  MenuItem,
} from "@mui/material";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import { useQueryClient } from "@tanstack/react-query";
import { useMe } from "../hooks/useUsers";
import { useAuth } from "../hooks/useAuth";
import FieldworkStatus from "../components/interviewer/FieldworkStatus";

export default function InterviewerLayout() {
  const { data: remoteUser } = useMe();
  const { user: localUser, logout } = useAuth();
  const user = remoteUser ?? localUser;

  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  const open = Boolean(anchorEl);

  const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleLogout = () => {
    logout();
    queryClient.clear();
    navigate("/login");
  };

  return (
    <Box sx={{ display: "flex" }}>
      <AppBar
        position="fixed"
        elevation={1}
        sx={{
          bgcolor: "#2f2e7d",
          color: "white",
        }}
      >
        <Toolbar
          sx={{
            minHeight: "72px !important",
            px: { xs: 2, md: 3 },
            gap: 2,
          }}
        >
          {/* Logo */}
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              flexShrink: 0,
            }}
          >
            <Box
              component="img"
              src="/logo.jpeg"
              alt="Logo"
              sx={{
                height: 80,
                width: 190,
                objectFit: "contain",
                bgcolor: "white",
                borderRadius: 1,
                p: 0.5,
              }}
            />

            <Typography
              variant="h6"
              sx={{
                color: "white",
                fontWeight: 700,
                whiteSpace: "nowrap",
              }}
            >
              Monitoreo de Condiciones de Vida
            </Typography>
          </Box>

          <Box sx={{ flexGrow: 1 }} />

          {/* Saludo */}
          <Typography
            sx={{
              fontWeight: 500,
              whiteSpace: "nowrap",
              display: { xs: "none", sm: "block" },
            }}
          >
            Hola, {user?.firstName} 👋
          </Typography>

          {/* Avatar */}
          <IconButton onClick={handleMenuOpen} color="inherit">
            <Avatar
              sx={{
                bgcolor: "rgba(255,255,255,.25)",
                width: 42,
                height: 42,
              }}
            >
              {user?.firstName?.charAt(0).toUpperCase()}
            </Avatar>
          </IconButton>

          <Menu
            anchorEl={anchorEl}
            open={open}
            onClose={handleMenuClose}
            anchorOrigin={{
              vertical: "bottom",
              horizontal: "right",
            }}
            transformOrigin={{
              vertical: "top",
              horizontal: "right",
            }}
          >
            <MenuItem onClick={handleLogout}>
              <LogoutOutlinedIcon sx={{ mr: 1 }} />
              Cerrar sesión
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          mt: 8,
          px: {
            xs: 2,
            md: 4,
          },
          py: 4,
          maxWidth: 1300,
          mx: "auto",
          width: "100%",
        }}
      >
        <Box sx={{ mb: 3 }}>
          <FieldworkStatus />
        </Box>
        <Outlet />
      </Box>
    </Box>
  );
}
