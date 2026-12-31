/**
 * Netlify catch-all function.
 * All /api/* requests are routed here via netlify.toml redirects.
 */

import serverless from 'serverless-http';
import app from '../../api/_app.js';

export const handler = serverless(app);
