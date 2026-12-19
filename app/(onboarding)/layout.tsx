/**
 * Onboarding has no tab bar and no sync loop — there is no session yet, so
 * there is nothing to sync. The route group keeps this out of the URL.
 */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
