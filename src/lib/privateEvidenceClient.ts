import { useAuthStore } from "@/store/authStore";
import { createPrivateEvidenceTransport } from "./privateEvidenceTransport.mjs";
export const MEDIATED_EVIDENCE = import.meta.env.VITE_SECURITY_EVIDENCE_GATEWAY === "true";
const transport = createPrivateEvidenceTransport({
  mediated: MEDIATED_EVIDENCE,
  baseUrl: import.meta.env.VITE_SUPABASE_URL,
  publicKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  getSession: () => useAuthStore.getState().session,
});
export const downloadPrivateEvidence = transport.download;
export const uploadPrivateEvidence = transport.upload;
