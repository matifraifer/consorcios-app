import { createTheme } from '@mui/material/styles'

const theme = createTheme({
  palette: {
    primary: {
      main: '#1976d2',
    },
    secondary: {
      main: '#dc004e',
    },
    background: {
      default: '#f5f5f5',
    },
  },
  typography: {
    fontFamily: '"Poppins", "Helvetica", "Arial", sans-serif',
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        // Safari iOS hace zoom al enfocar un campo con fuente menor a 16px.
        // En mobile (< 600px) todos los campos de texto usan 16px, en toda la app.
        '@media (max-width: 599.95px)': {
          'input, textarea, select': { fontSize: '16px !important' },
        },
      },
    },
  },
})

export default theme
