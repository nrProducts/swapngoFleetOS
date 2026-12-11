/** Where riders open the app; set VITE_RIDER_APP_URL for a deployed build. */
export const riderAppUrl: string =
  import.meta.env.VITE_RIDER_APP_URL || (import.meta.env.DEV ? "http://localhost:8081" : "");
