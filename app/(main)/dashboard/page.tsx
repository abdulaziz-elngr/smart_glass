'use client';

import { ActionGrid, Disclaimer, LiveCard, ResultCard, StatusCard, VoiceCard } from '@/components/AssistantParts';

export default function AssistantPage() {
  return (
    <div className="space-y-4">
      <StatusCard />
      <ActionGrid />
      <LiveCard />
      <ResultCard />
      <VoiceCard />
      <Disclaimer />
    </div>
  );
}
