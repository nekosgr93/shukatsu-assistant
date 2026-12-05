import { z } from 'zod';
import { ja } from '@/messages/ja';

const email = z.string().trim().pipe(z.email({ error: ja.auth.invalidEmail }));
const newPassword = z.string().min(8, { error: ja.auth.passwordTooShort });

export const signInSchema = z.object({
  email,
  password: z.string().min(1, { error: ja.auth.invalidCredentials }),
});

export const signUpSchema = z.object({
  email,
  password: newPassword,
});

export const resetRequestSchema = z.object({ email });

export const newPasswordSchema = z
  .object({
    password: newPassword,
    passwordConfirm: z.string(),
  })
  .refine((v) => v.password === v.passwordConfirm, {
    error: ja.auth.passwordMismatch,
    path: ['passwordConfirm'],
  });
