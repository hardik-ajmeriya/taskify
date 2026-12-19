import { ForgotScreen } from '@/components/auth/forgot-screen';

export default async function ForgotPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return <ForgotScreen initialError={error} />;
}
