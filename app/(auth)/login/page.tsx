'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Lock, Mail, ShieldAlert } from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

const loginSchema = z.object({
  email: z.string().email({ message: 'البريد الإلكتروني غير صحيح' }),
  password: z.string().min(6, { message: 'كلمة المرور يجب أن لا تقل عن 6 أحرف' }),
});

type LoginFormData = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { locale, setLocale, t, isRTL } = useI18n();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = async (data: LoginFormData) => {
    try {
      setIsLoading(true);
      setErrorMessage(null);

      const result = await signIn('credentials', {
        email: data.email.trim(),
        password: data.password,
        redirect: false,
      });

      if (result?.error) {
        if (
          result.error.includes('DatabaseConnectionError') ||
          result.error.toLowerCase().includes('database')
        ) {
          setErrorMessage(
            locale === 'ar'
              ? 'تعذر الاتصال بقاعدة البيانات. يرجى التأكد من ضبط متغير DATABASE_URL في لوحة تحكم Vercel'
              : 'Could not connect to the database. Please verify DATABASE_URL in Vercel settings.'
          );
        } else if (result.error === 'Configuration') {
          setErrorMessage(
            locale === 'ar'
              ? 'خطأ في إعدادات المصادقة في السيرفر'
              : 'Authentication server configuration error.'
          );
        } else {
          setErrorMessage(
            locale === 'ar'
              ? 'بيانات الدخول غير صحيحة، يرجى التأكد والمحاولة مرة أخرى'
              : 'Invalid credentials. Please verify and try again.'
          );
        }
      } else {
        window.location.href = '/';
      }
    } catch (err: any) {
      setErrorMessage(
        locale === 'ar'
          ? 'حدث خطأ في الاتصال بالخادم'
          : 'Server connection error.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card className="w-full border-slate-200 shadow-xl dark:border-slate-800">
      <CardHeader className="space-y-2 text-center pb-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-2xl text-white shadow-lg shadow-blue-500/30">
          ⚙️
        </div>
        <CardTitle className="text-xl sm:text-2xl font-bold">
          {locale === 'ar' ? 'نظام إدارة المحامل وقطع الغيار' : 'EgyBearings ERP System'}
        </CardTitle>
        <CardDescription className="text-xs sm:text-sm">
          {locale === 'ar'
            ? 'سجّل دخولك للوصول إلى لوحة المبيعات والمخزون والاستيراد'
            : 'Sign in to access sales, inventory, and import operations'}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {errorMessage && (
          <div className="flex items-center gap-2 rounded-lg bg-red-500/10 p-3 text-xs sm:text-sm text-red-600 dark:text-red-400 border border-red-500/20">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-xs sm:text-sm font-medium">
              {locale === 'ar' ? 'البريد الإلكتروني' : 'Email Address'}
            </Label>
            <div className="relative">
              <Mail className="absolute top-2.5 h-4 w-4 text-muted-foreground rtl:right-3 ltr:left-3" />
              <Input
                id="email"
                type="email"
                placeholder="name@company.com"
                {...register('email')}
                className="rtl:pr-9 ltr:pl-9"
              />
            </div>
            {errors.email && (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password" className="text-xs sm:text-sm font-medium">
                {locale === 'ar' ? 'كلمة المرور' : 'Password'}
              </Label>
            </div>
            <div className="relative">
              <Lock className="absolute top-2.5 h-4 w-4 text-muted-foreground rtl:right-3 ltr:left-3" />
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                {...register('password')}
                className="rtl:pr-9 rtl:pl-9 ltr:pl-9 ltr:pr-9"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute top-2.5 text-muted-foreground hover:text-foreground rtl:left-3 ltr:right-3"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {errors.password && (
              <p className="text-xs text-destructive">{errors.password.message}</p>
            )}
          </div>

          <Button
            type="submit"
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 h-11"
            disabled={isLoading}
          >
            {isLoading
              ? locale === 'ar'
                ? 'جاري التحقق...'
                : 'Signing in...'
              : locale === 'ar'
              ? 'تسجيل الدخول'
              : 'Sign In'}
          </Button>
        </form>
      </CardContent>

      <CardFooter className="flex items-center justify-between border-t p-3 text-xs text-muted-foreground">
        <span>© 2026 EgyBearings Distribution</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
          className="h-7 text-xs"
        >
          {locale === 'ar' ? 'English' : 'عربي'}
        </Button>
      </CardFooter>
    </Card>
  );
}
