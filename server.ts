/**
 * Local development server – runs the shared Express app.
 * Run via:  npm run dev:server
 * Or both together:  npm run dev:all
 */

import 'dotenv/config';
import app from './api/_app.js';

const PORT = process.env.API_PORT ?? 3001;
app.listen(PORT, () => {
  console.log(`API server running on http://localhost:${PORT}`);
});
