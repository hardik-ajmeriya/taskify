import { LoginScreen } from '@/components/auth/login-screen';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return <LoginScreen initialError={error} />;
}
