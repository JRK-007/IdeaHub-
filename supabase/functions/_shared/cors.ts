// Strict CORS helper allowing only this application's origins (never wildcard `*`).

const BASE_ALLOWED_ORIGINS = [
  'https://ideahubplus.app',
  'https://www.ideahubplus.app',
  'https://ideahubplus.com',
  'https://www.ideahubplus.com',
  'https://ais-dev-nmopz5cjw6buiefjtjbyr3-700336795967.asia-east1.run.app',
  'https://ais-pre-nmopz5cjw6buiefjtjbyr3-700336795967.asia-east1.run.app',
  'https://oujhkwyquwbuwwextzhx.lovableproject.com',
  'https://id-preview--b94c0cdd-1e24-4207-9e30-d64902962004.lovable.app',
  'https://idea-hub-plus.lovable.app',
  'https://ideahub.lovable.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8080',
  'http://localhost:8888',
];

function getAllowedOrigins(): Set<string> {
  const allowed = new Set(BASE_ALLOWED_ORIGINS);
  const envSingle = Deno.env.get('ALLOWED_ORIGIN');
  if (envSingle) allowed.add(envSingle.trim());
  const envList = Deno.env.get('ALLOWED_ORIGINS');
  if (envList) {
    for (const item of envList.split(',')) {
      const trimmed = item.trim();
      if (trimmed) allowed.add(trimmed);
    }
  }
  return allowed;
}

export function isAllowedAppOrigin(origin: string | null): boolean {
  if (!origin) return false;
  return getAllowedOrigins().has(origin);
}

export function buildAppCorsHeaders(req: Request): {
  allowed: boolean;
  headers: Record<string, string>;
} {
  const origin = req.headers.get('origin');
  if (!origin) {
    return { allowed: true, headers: { Vary: 'Origin' } };
  }
  if (isAllowedAppOrigin(origin)) {
    return {
      allowed: true,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Credentials': 'true',
        Vary: 'Origin',
      },
    };
  }
  return { allowed: false, headers: { Vary: 'Origin' } };
}
