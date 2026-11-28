export type AuthErrorKey =
  | 'invalidCredentials'
  | 'emailTaken'
  | 'passwordShort'
  | 'tokenExpired'
  | 'rateLimited'
  | 'currentPasswordWrong'
  | 'googleFailed'
  | 'generic';

const BY_CODE: Record<string, AuthErrorKey> = {
  INVALID_EMAIL_OR_PASSWORD: 'invalidCredentials',
  INVALID_EMAIL: 'invalidCredentials',
  // Neutral wording: the message never confirms that the address is registered.
  USER_ALREADY_EXISTS: 'emailTaken',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'emailTaken',
  PASSWORD_TOO_SHORT: 'passwordShort',
  INVALID_TOKEN: 'tokenExpired',
  TOKEN_EXPIRED: 'tokenExpired',
  INVALID_PASSWORD: 'currentPasswordWrong',
};

/** Better Auth client error → message key under `auth.errors`. */
export function authErrorKey(
  error: { code?: string | undefined; status?: number | undefined } | null | undefined,
): AuthErrorKey {
  if (error?.status === 429) return 'rateLimited';
  return (error?.code && BY_CODE[error.code]) || 'generic';
}
