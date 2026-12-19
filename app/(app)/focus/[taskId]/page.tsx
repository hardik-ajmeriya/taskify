import { FocusScreen } from '@/components/focus/focus-screen';

export default async function FocusPage({ params }: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await params;
  return <FocusScreen taskId={taskId} />;
}
