/**
 * Ukázková verze pro artefakt na claude.ai (`npm run build:artifact`).
 * Běží v izolovaném rámu: bez service workeru, mikrofonu, polohy, oznámení a bez přístupu ke Googlu i Claude API.
 * Data zůstávají jen v prohlížeči.
 */
export const ARTIFACT = import.meta.env.VITE_ARTIFACT === '1';
