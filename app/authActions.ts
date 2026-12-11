'use server';

import bcrypt from 'bcryptjs';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { db } from '../prisma/db';
import { signSession } from '../lib/session';
import { checkRateLimit } from '../lib/security';
import { validateFtiNpm } from '../lib/npmValidation';

export type AuthActionState = {
  error?: string;
} | null;

const ALLOWED_JURUSAN = [
  'Informatika',
  'Teknik Mesin',
  'Teknik Elektro',
  'Teknik Industri',
  'Agroteknologi',
] as const;

async function getActionClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return h.get('x-real-ip')?.trim() || 'unknown-ip';
}

function normalizeWaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export async function registerStudent(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const ip = await getActionClientIp();
  const limit = checkRateLimit(`register:${ip}`, 5, 5 * 60 * 1000);
  if (!limit.allowed) {
    return {
      error: `Terlalu banyak percobaan pendaftaran. Coba lagi dalam ${limit.retryAfterSec} detik.`,
    };
  }

  const name = String(formData.get('name') || '').trim();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const npm = String(formData.get('npm') || '').trim();
  const jurusan = String(formData.get('jurusan') || '').trim();
  const kelas = String(formData.get('kelas') || '').trim().toUpperCase();
  const whatsapp = String(formData.get('whatsapp') || '').trim();
  const password = String(formData.get('password') || '');

  if (!name || !email || !npm || !jurusan || !kelas || !whatsapp || !password) {
    return { error: 'Semua kolom wajib diisi.' };
  }

  if (!ALLOWED_JURUSAN.includes(jurusan as (typeof ALLOWED_JURUSAN)[number])) {
    return { error: 'Silakan pilih jurusan FTI yang tersedia pada daftar.' };
  }

  const npmCheck = validateFtiNpm(npm);
  if (!npmCheck.valid) {
    return { error: npmCheck.error };
  }

  if (password.length < 6) {
    return { error: 'Password minimal 6 karakter.' };
  }

  let isSuccess = false;

  try {
    const existingNpm = await db.orm.public.User.where({ npm }).first();
    if (existingNpm) {
      return {
        error: 'NPM sudah terdaftar. Silakan langsung masuk menggunakan NPM.',
      };
    }

    const existingEmail = await db.orm.public.User.where({ email }).first();
    if (existingEmail) {
      return { error: 'Email sudah digunakan oleh akun lain.' };
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await db.orm.public.User.create({
      name,
      email,
      npm,
      jurusan,
      kelas,
      whatsapp,
      password: hashedPassword,
    });

    const created =
      user ?? (await db.orm.public.User.where({ npm }).first());

    if (!created) {
      return { error: 'Gagal membuat akun. Silakan coba lagi.' };
    }

    const cookieStore = await cookies();
    cookieStore.set(
      'user_session',
      signSession({
        id: created.id,
        name: created.name,
        email: created.email,
        npm: created.npm,
        jurusan: created.jurusan || jurusan,
        kelas: created.kelas,
        whatsapp: created.whatsapp,
      }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      }
    );

    isSuccess = true;
  } catch (err) {
    console.error('Register error:', err);
    return { error: 'Terjadi kesalahan pada server saat mendaftar.' };
  }

  if (isSuccess) {
    redirect('/');
  }

  return null;
}

export async function loginStudent(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const ip = await getActionClientIp();
  const limit = checkRateLimit(`login:${ip}`, 6, 5 * 60 * 1000);
  if (!limit.allowed) {
    return {
      error: `Terlalu banyak percobaan login. Coba lagi dalam ${limit.retryAfterSec} detik.`,
    };
  }

  const npm = String(formData.get('npm') || '').trim();
  const password = String(formData.get('password') || '');
  const rawRedirect = String(formData.get('redirectTo') || '').trim();
  const targetPath =
    rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/';

  if (!npm || !password) {
    return { error: 'NPM dan password wajib diisi.' };
  }

  let isAuthenticated = false;

  try {
    const user = await db.orm.public.User.where({ npm }).first();

    if (!user) {
      return {
        error:
          'NPM tidak ditemukan. Pastikan mengisi angka NPM dengan benar.',
      };
    }

    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return { error: 'Password salah.' };
    }

    const cookieStore = await cookies();
    cookieStore.set(
      'user_session',
      signSession({
        id: user.id,
        name: user.name,
        email: user.email,
        npm: user.npm,
        jurusan: user.jurusan || 'Informatika',
        kelas: user.kelas,
        whatsapp: user.whatsapp,
      }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      }
    );

    isAuthenticated = true;
  } catch (err) {
    console.error('Login student error:', err);
    return { error: 'Gagal terhubung ke database.' };
  }

  if (isAuthenticated) {
    redirect(targetPath);
  }

  return null;
}

export async function resetPassword(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const ip = await getActionClientIp();
  const limit = checkRateLimit(`reset-pw:${ip}`, 5, 5 * 60 * 1000);
  if (!limit.allowed) {
    return {
      error: `Terlalu banyak percobaan reset password. Coba lagi dalam ${limit.retryAfterSec} detik.`,
    };
  }

  const npm = String(formData.get('npm') || '').trim();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const whatsapp = String(formData.get('whatsapp') || '').trim();
  const newPassword = String(formData.get('newPassword') || '');
  const confirmPassword = String(formData.get('confirmPassword') || '');

  if (!npm || !email || !whatsapp || !newPassword || !confirmPassword) {
    return { error: 'Semua kolom wajib diisi.' };
  }

  if (newPassword.length < 6) {
    return { error: 'Password baru minimal 6 karakter.' };
  }

  if (newPassword !== confirmPassword) {
    return { error: 'Konfirmasi password baru tidak cocok.' };
  }

  const inputWaNormalized = normalizeWaPhone(whatsapp);
  if (inputWaNormalized.length < 10) {
    return { error: 'Format nomor WhatsApp tidak valid.' };
  }

  let isResetSuccess = false;

  try {
    const user = await db.orm.public.User.where({ npm }).first();

    if (
      !user ||
      user.email.trim().toLowerCase() !== email ||
      normalizeWaPhone(user.whatsapp) !== inputWaNormalized
    ) {
      return {
        error:
          'Kombinasi NPM, Email, dan Nomor WhatsApp tidak cocok dengan data pendaftaran.',
      };
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await db.orm.public.User.where({ id: user.id }).update({
      password: hashedPassword,
    });

    isResetSuccess = true;
  } catch (err) {
    console.error('Reset password error:', err);
    return {
      error: 'Terjadi kesalahan pada server saat memperbarui password.',
    };
  }

  if (isResetSuccess) {
    redirect('/login?reset=success');
  }

  return null;
}

export async function logoutStudent() {
  const cookieStore = await cookies();
  cookieStore.delete('user_session');
  redirect('/');
}