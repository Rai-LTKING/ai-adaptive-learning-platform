import dotenv from 'dotenv';
import path from 'node:path';
import { requireJwtSecrets } from './auth-secrets.validation';

// Route imports run before index.ts executes its dotenv calls.
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const jwtSecrets = requireJwtSecrets(process.env);
