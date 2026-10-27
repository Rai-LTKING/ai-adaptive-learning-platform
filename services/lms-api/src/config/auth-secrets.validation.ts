export function requireJwtSecrets(env: NodeJS.ProcessEnv): { access: string; refresh: string } {
  const access = env.JWT_SECRET;
  const refresh = env.JWT_REFRESH_SECRET;

  if (!access?.trim() || !refresh?.trim()) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be configured before starting LMS API.');
  }
  if (access.length < 32 || refresh.length < 32) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be at least 32 characters.');
  }
  if (access === refresh) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different.');
  }

  return { access, refresh };
}
