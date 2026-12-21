import { handleApi } from '../_lib/api.js';

// Catch-all Pages Function for /api and /api/*.
export const onRequest = async (context) => handleApi(context.request, context.env);
