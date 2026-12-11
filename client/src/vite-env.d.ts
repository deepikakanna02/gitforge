/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional: origin that serves /uploads, when the host doesn't forward it to the API. */
  readonly VITE_API_URL?: string;
  /** Optional: the API server's origin for live updates (Socket.IO), e.g. on Vercel. */
  readonly VITE_SOCKET_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
