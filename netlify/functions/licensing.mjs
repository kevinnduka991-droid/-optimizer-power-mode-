// Local-development shim. The Netlify deploy zip replaces this file with the
// real backend/licensing.mjs at the zip root so api.js can import it directly.
export * from '../../backend/licensing.mjs';
