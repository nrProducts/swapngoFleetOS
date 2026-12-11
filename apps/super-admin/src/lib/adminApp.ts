// Where a client's administrators sign in. No localhost fallback in a built app:
// anything that points people there is hidden until this is set.
export const ADMIN_APP_URL: string =
  import.meta.env.VITE_ADMIN_APP_URL || (import.meta.env.DEV ? "http://localhost:5175" : "");
