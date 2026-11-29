/** @type {import('tailwindcss').Config} */
const slate = {
  50: "#f5f6f8",
  100: "#eceff3",
  200: "#dfe4ec",
  300: "#cad2de",
  400: "#9aa5b6",
  500: "#6e7889",
  600: "#545f71",
  700: "#424c5c",
  800: "#343d4b",
  900: "#2b3445",
  950: "#232b3a",
};

const stone = {
  50: "#f8f7f5",
  100: "#f1efe9",
  200: "#e4e1d9",
  300: "#d2cec3",
  400: "#a8a295",
  500: "#7e796e",
  600: "#635f56",
  700: "#4f4c45",
  800: "#3d3b36",
  900: "#2f2e2b",
  950: "#242320",
};

const brand = {
  50: "#f2f4f8",
  100: "#e4e9f1",
  200: "#ccd5e4",
  300: "#aab8cf",
  400: "#8294b3",
  500: "#66789b",
  600: "#56688a",
  700: "#475776",
  800: "#3c4962",
  900: "#333e52",
  950: "#252d3c",
};

const sage = {
  50: "#f2f6f4",
  100: "#e3ece8",
  200: "#c8dad2",
  300: "#a4c0b4",
  400: "#7ea193",
  500: "#618678",
  600: "#507265",
  700: "#425e54",
  800: "#374d45",
  900: "#2f403a",
  950: "#1e2a26",
};

const sand = {
  50: "#f8f5ef",
  100: "#efe9dc",
  200: "#e2d7c0",
  300: "#cfbe9d",
  400: "#b8a179",
  500: "#9f875e",
  600: "#86704c",
  700: "#6e5c3f",
  800: "#5b4d37",
  900: "#4c4130",
  950: "#2d261c",
};

const roseMuted = {
  50: "#f9f3f3",
  100: "#f2e5e6",
  200: "#e6cdd0",
  300: "#d4aeb2",
  400: "#bd898f",
  500: "#a46c73",
  600: "#8f595d",
  700: "#77494d",
  800: "#623d40",
  900: "#523538",
  950: "#311f21",
};

export default {
  content: [
    "./frontend/index.html",
    "./frontend/src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "Inter", "ui-sans-serif", "system-ui", "-apple-system", "sans-serif"],
      },
      colors: {
        slate,
        stone,
        brand,
        indigo: brand,
        violet: brand,
        blue: brand,
        sky: brand,
        teal: sage,
        sage,
        green: sage,
        emerald: sage,
        sand,
        amber: sand,
        yellow: sand,
        orange: sand,
        peach: roseMuted,
        rose: roseMuted,
        red: roseMuted,
        lavender: brand,
        navy: "#2b3445",
        vio: "#56688a",
        "vio-dark": "#475776",
      },
    },
  },
  plugins: [],
};
