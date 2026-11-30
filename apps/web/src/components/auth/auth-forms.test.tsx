import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import id from '../../../messages/id.json';
import { PasswordForm } from '../account/password-form.tsx';
import { ProfileForm } from '../account/profile-form.tsx';
import { SignOutButton } from '../account/sign-out-button.tsx';
import { ForgotForm } from './forgot-form.tsx';
import { ResetForm } from './reset-form.tsx';
import { SignInForm } from './sign-in-form.tsx';
import { SignUpForm } from './sign-up-form.tsx';
import { VerifyPanel } from './verify-panel.tsx';

const client = vi.hoisted(() => ({
  signIn: { email: vi.fn(), social: vi.fn() },
  signUp: { email: vi.fn() },
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  sendVerificationEmail: vi.fn(),
  updateUser: vi.fn(),
  changePassword: vi.fn(),
  signOut: vi.fn(),
}));
const nav = vi.hoisted(() => ({ hardNavigate: vi.fn() }));

vi.mock('@/lib/auth/client.ts', () => ({ authClient: client }));
vi.mock('@/lib/hard-navigate.ts', () => nav);
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/masuk',
}));

const ok = { data: {}, error: null };
const fail = (code: string, status = 400) => ({ data: null, error: { code, status, message: code } });

function renderIn(node: ReactNode, locale: 'id' | 'en' = 'id') {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'id' ? id : en}>
      {node}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('sign in', () => {
  it('uses autofill-friendly fields and goes to the safe next page', async () => {
    client.signIn.email.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderIn(<SignInForm next="/akun" googleEnabled={false} />);
    const email = screen.getByLabelText('Email');
    const password = screen.getByLabelText('Kata sandi', { selector: 'input' });
    // jsdom lacks the autocomplete/spellcheck IDL properties: check the attributes the browser reads.
    expect(email).toHaveAttribute('type', 'email');
    expect(email).toHaveAttribute('autocomplete', 'username');
    expect(email).toHaveAttribute('spellcheck', 'false');
    expect(email).toBeRequired();
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(password).toBeRequired();
    await user.type(email, 'rina@example.com');
    await user.type(password, 'kata-sandi-panjang');
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(client.signIn.email).toHaveBeenCalledWith({
      email: 'rina@example.com',
      password: 'kata-sandi-panjang',
    });
    expect(nav.hardNavigate).toHaveBeenCalledWith('/akun');
  });

  it.each([
    [fail('INVALID_EMAIL_OR_PASSWORD', 401), 'Email atau kata sandi tidak cocok.'],
    [fail('TOO_MANY_REQUESTS', 429), 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.'],
    [fail('SOMETHING_ELSE', 500), 'Ada yang tidak beres. Coba lagi.'],
  ])('shows a readable error for %j', async (response, message) => {
    client.signIn.email.mockResolvedValue(response);
    const user = userEvent.setup();
    renderIn(<SignInForm next="/" googleEnabled={false} />);
    await user.type(screen.getByLabelText('Email'), 'rina@example.com');
    await user.type(screen.getByLabelText('Kata sandi', { selector: 'input' }), 'kata-sandi-panjang');
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(nav.hardNavigate).not.toHaveBeenCalled();
  });

  it('toggles password visibility with a pressed state', async () => {
    const user = userEvent.setup();
    renderIn(<SignInForm next="/" googleEnabled={false} />);
    const toggle = screen.getByRole('button', { name: 'Tampilkan kata sandi' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Kata sandi', { selector: 'input' })).toHaveAttribute('type', 'text');
  });

  it('offers Google only when it is configured, and returns to next', async () => {
    const user = userEvent.setup();
    const { unmount } = renderIn(<SignInForm next="/" googleEnabled={false} />);
    expect(screen.queryByRole('button', { name: 'Lanjut dengan Google' })).toBeNull();
    unmount();
    renderIn(<SignInForm next="/account" googleEnabled />, 'en');
    await user.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(client.signIn.social).toHaveBeenCalledWith({
      provider: 'google',
      callbackURL: '/account',
      errorCallbackURL: '/sign-in?error=google',
    });
  });

  it('links to forgot password and sign up', () => {
    renderIn(<SignInForm next="/" googleEnabled={false} />);
    expect(screen.getByRole('link', { name: 'Lupa kata sandi?' })).toHaveAttribute('href', '/id/lupa-sandi');
    expect(screen.getByRole('link', { name: 'Daftar' })).toHaveAttribute('href', '/id/daftar');
  });
});

describe('sign up', () => {
  async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('Nama'), 'Rina');
    await user.type(screen.getByLabelText('Email'), 'rina@example.com');
    await user.type(screen.getByLabelText(/^Kata sandi/, { selector: 'input' }), 'kata-sandi-panjang');
    await user.click(screen.getByRole('button', { name: 'Buat akun' }));
  }

  it('asks for a new password of 10+ characters and confirms by email', async () => {
    client.signUp.email.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderIn(<SignUpForm next="/id/akun" googleEnabled={false} />);
    expect(screen.getByLabelText('Nama')).toHaveAttribute('autocomplete', 'name');
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username');
    const password = screen.getByLabelText(/^Kata sandi/, { selector: 'input' });
    expect(password).toMatchObject({ autocomplete: 'new-password', minLength: 10 });
    expect(password).toHaveAccessibleDescription('Minimal 10 karakter.');
    await fillAndSubmit(user);
    expect(client.signUp.email).toHaveBeenCalledWith({
      name: 'Rina',
      email: 'rina@example.com',
      password: 'kata-sandi-panjang',
      callbackURL: '/id/verifikasi-email',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('rina@example.com');
    expect(screen.getByRole('link', { name: 'Lanjut' })).toHaveAttribute('href', '/id/akun');
  });

  it('does not confirm that an email is registered', async () => {
    client.signUp.email.mockResolvedValue(fail('USER_ALREADY_EXISTS', 422));
    const user = userEvent.setup();
    renderIn(<SignUpForm next="/" googleEnabled={false} />);
    await fillAndSubmit(user);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Akun tidak bisa dibuat dengan email ini');
    expect(alert.textContent).not.toMatch(/sudah terdaftar|already exists/i);
  });
});

describe('forgot password', () => {
  it('always answers neutrally and sends the reset page of the current language', async () => {
    client.requestPasswordReset.mockResolvedValue(fail('USER_NOT_FOUND', 400));
    const user = userEvent.setup();
    renderIn(<ForgotForm />, 'en');
    await user.type(screen.getByLabelText('Email'), 'who@example.com');
    await user.click(screen.getByRole('button', { name: 'Send link' }));
    expect(client.requestPasswordReset).toHaveBeenCalledWith({
      email: 'who@example.com',
      redirectTo: '/reset-password',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('If who@example.com has an account');
  });

  it('still reports rate limiting', async () => {
    client.requestPasswordReset.mockResolvedValue(fail('TOO_MANY_REQUESTS', 429));
    const user = userEvent.setup();
    renderIn(<ForgotForm />);
    await user.type(screen.getByLabelText('Email'), 'who@example.com');
    await user.click(screen.getByRole('button', { name: 'Kirim tautan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Terlalu banyak percobaan');
  });
});

describe('reset password', () => {
  it('turns an expired link into a request for a new one', () => {
    renderIn(<ResetForm token={null} error="INVALID_TOKEN" />);
    expect(screen.getByRole('heading', { name: 'Tautan kedaluwarsa' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Minta tautan baru' })).toHaveAttribute('href', '/id/lupa-sandi');
    expect(screen.queryByLabelText('Kata sandi baru', { selector: 'input' })).toBeNull();
  });

  it('saves the new password and points to sign in', async () => {
    client.resetPassword.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderIn(<ResetForm token="tok123" error={null} />);
    const input = screen.getByLabelText('Kata sandi baru', { selector: 'input' });
    expect(input).toHaveAttribute('autocomplete', 'new-password');
    await user.type(input, 'kata-sandi-baru-1');
    await user.click(screen.getByRole('button', { name: 'Simpan kata sandi' }));
    expect(client.resetPassword).toHaveBeenCalledWith({ newPassword: 'kata-sandi-baru-1', token: 'tok123' });
    expect(await screen.findByRole('status')).toHaveTextContent('Kata sandi diperbarui');
    expect(screen.getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/id/masuk');
  });

  it('shows the expired state when the token is rejected on submit', async () => {
    client.resetPassword.mockResolvedValue(fail('INVALID_TOKEN', 400));
    const user = userEvent.setup();
    renderIn(<ResetForm token="old" error={null} />);
    await user.type(screen.getByLabelText('Kata sandi baru', { selector: 'input' }), 'kata-sandi-baru-1');
    await user.click(screen.getByRole('button', { name: 'Simpan kata sandi' }));
    expect(await screen.findByRole('heading', { name: 'Tautan kedaluwarsa' })).toBeInTheDocument();
  });
});

describe('verify email', () => {
  it('lets a signed-in, unverified customer resend the link', async () => {
    client.sendVerificationEmail.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderIn(<VerifyPanel state="pending" email="rina@example.com" next="/akun" />);
    expect(screen.getByText(/rina@example.com/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kirim ulang tautan' }));
    expect(client.sendVerificationEmail).toHaveBeenCalledWith({
      email: 'rina@example.com',
      callbackURL: '/id/verifikasi-email',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Tautan baru sudah dikirim');
  });

  it('explains an expired link and offers a resend', () => {
    renderIn(<VerifyPanel state="expired" email="rina@example.com" next="/" />);
    expect(screen.getByRole('heading', { name: 'Tautan verifikasi kedaluwarsa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kirim ulang tautan' })).toBeInTheDocument();
  });

  it('asks a signed-out visitor with an expired link to sign in first', () => {
    renderIn(<VerifyPanel state="expired" email={null} next="/" />);
    expect(screen.getByText('Masuk dulu untuk meminta tautan verifikasi baru.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Masuk' })).toHaveAttribute(
      'href',
      '/id/masuk?next=%2Fid%2Fverifikasi-email',
    );
  });

  it('confirms a verified email and continues', () => {
    renderIn(<VerifyPanel state="done" email="rina@example.com" next="/id/akun" />);
    expect(screen.getByRole('heading', { name: 'Email terverifikasi' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lanjut' })).toHaveAttribute('href', '/id/akun');
  });
});

describe('account', () => {
  it('saves the name', async () => {
    client.updateUser.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderIn(<ProfileForm name="Rina" />);
    const input = screen.getByLabelText('Nama');
    await user.clear(input);
    await user.type(input, 'Rina Putri');
    await user.click(screen.getByRole('button', { name: 'Simpan nama' }));
    expect(client.updateUser).toHaveBeenCalledWith({ name: 'Rina Putri' });
    expect(await screen.findByRole('status')).toHaveTextContent('Tersimpan.');
  });

  it('changes the password, signs out other devices, and reports a wrong current password', async () => {
    client.changePassword.mockResolvedValueOnce(fail('INVALID_PASSWORD', 400)).mockResolvedValueOnce(ok);
    const user = userEvent.setup();
    renderIn(<PasswordForm />);
    const current = screen.getByLabelText('Kata sandi saat ini', { selector: 'input' });
    const next = screen.getByLabelText(/^Kata sandi baru/, { selector: 'input' });
    expect(current).toHaveAttribute('autocomplete', 'current-password');
    expect(next).toHaveAttribute('autocomplete', 'new-password');
    await user.type(current, 'salah-salah-salah');
    await user.type(next, 'kata-sandi-baru-1');
    await user.click(screen.getByRole('button', { name: 'Ganti kata sandi' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kata sandi saat ini salah.');
    await user.click(screen.getByRole('button', { name: 'Ganti kata sandi' }));
    expect(client.changePassword).toHaveBeenLastCalledWith({
      currentPassword: 'salah-salah-salah',
      newPassword: 'kata-sandi-baru-1',
      revokeOtherSessions: true,
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Kata sandi diganti');
  });

  it('signs out and goes home', async () => {
    client.signOut.mockResolvedValue(ok);
    const user = userEvent.setup();
    renderIn(<SignOutButton />, 'en');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(client.signOut).toHaveBeenCalled();
    expect(nav.hardNavigate).toHaveBeenCalledWith('/');
  });
});
